import React, { useCallback, useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import {
  AlertTriangle,
  Check,
  ChevronDown,
  Download,
  ExternalLink,
  FolderOpen,
  Image as ImageIcon,
  RefreshCw,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import type { FirestoreUserProfile } from '../../lib/firebase';
import {
  baixarPhotogencyProject,
  baixarPhotogencyProjectBytes,
  excluirPhotogencyProject,
  formatPhotogencyDate,
  formatPhotogencySize,
  guardarPhotogencyProject,
  listarPhotogencyProjectsOnce,
  photogencyBaseName,
  photogencyFormatoOf,
  probePhotogencyStorage,
  resolvePhotogencyWorkspaceUid,
  subscribePhotogencyProjects,
  type PhotogencyProject,
} from '../../lib/photogencyStorage';

interface PhotoGencyTabProps {
  userProfile: FirestoreUserProfile | null;
  /** Volta para a aba padrão (Mural de Criativos & Artes). */
  onBackToHub?: () => void;
}

type IframeStatus = 'loading' | 'ready' | 'error';

/**
 * NUANCE (Fase 0b, registrada): o MIME errado NÃO produz falha dura no Chrome —
 * o fallback do `instantiate` carrega o wasm mesmo assim, só mais lento — e a
 * página stock do PhotoCraft NÃO tem botão "Tentar de novo" nem links
 * ?webgl/?cpu. Essa UI é do wrapper, não do upstream: o wrapper detecta a
 * carga travada por tempo (o elemento #photocraft_loading some quando o app
 * inicia de verdade) e mostra a própria tela de erro.
 */
const LOAD_TIMEOUT_MS = 60_000;
const POLL_MS = 1_000;

const AVISO_HONESTO =
  'Nada é salvo sozinho. Exporte o PNG e salve o arquivo .pcraft ou PSD antes de fechar ou recarregar a aba — fechar sem exportar apaga tudo. O trabalho não fica guardado no navegador. Primeira abertura baixa ~14 MB, depois fica em cache. Para deixar salvo ali dentro, use \'Guardar projeto\' em Meus projetos.';

const CREDITO =
  'PhotoGency — com tecnologia PhotoCraft, projeto open-source (MIT / Apache-2.0).';

const TEXTO_CARREGANDO =
  'Abrindo o PhotoGency… primeira abertura baixa ~14 MB, depois fica em cache.';

/**
 * Springs Apple (§3.8): SwiftUI response/dampingRatio convertidos para
 * stiffness/damping do Motion — stiffness = (2π/response)²,
 * damping = 2 · dampingRatio · √stiffness.
 * - Painel "Meus projetos" abrir/fechar: response 0.4, damping 1.0.
 * - Overlays (carregando/erro): response 0.3, damping 0.8 (blur junto com a escala).
 */
const PANEL_SPRING = { type: 'spring' as const, stiffness: 247, damping: 31 };
const OVERLAY_SPRING = { type: 'spring' as const, stiffness: 439, damping: 34 };
const NO_MOTION = { duration: 0 };

/** Press feedback (§3.8): escala 0.97 no ativo, 120 ms, só transform. */
const PRESS = 'transition-transform duration-[120ms] active:scale-[0.97]';

export const PhotoGencyTab: React.FC<PhotoGencyTabProps> = ({
  userProfile,
  onBackToHub,
}) => {
  const workspaceUid = resolvePhotogencyWorkspaceUid(userProfile);
  const iframeRef = useRef<HTMLIFrameElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const [iframeSrc, setIframeSrc] = useState('/photocraft/');
  const [iframeKey, setIframeKey] = useState(0);
  const [status, setStatus] = useState<IframeStatus>('loading');
  const [loadError, setLoadError] = useState<string | null>(null);

  const [projects, setProjects] = useState<PhotogencyProject[]>([]);
  const [storageAvailable, setStorageAvailable] = useState<boolean | null>(null);
  const [panelError, setPanelError] = useState<string | null>(null);
  const [panelBusy, setPanelBusy] = useState(false);
  const [pendingFile, setPendingFile] = useState<File | null>(null);
  const [pendingName, setPendingName] = useState('');
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [panelOpen, setPanelOpen] = useState(true);

  // §3.8: respeita prefers-reduced-motion (sem animação) e
  // prefers-reduced-transparency (material sólido em vez de translúcido).
  const reduceMotion = useReducedMotion();
  const [reduceTransparency, setReduceTransparency] = useState(false);
  useEffect(() => {
    const mq = window.matchMedia('(prefers-reduced-transparency: reduce)');
    const update = () => setReduceTransparency(mq.matches);
    update();
    mq.addEventListener('change', update);
    return () => mq.removeEventListener('change', update);
  }, []);
  const panelSpring = reduceMotion ? NO_MOTION : PANEL_SPRING;
  const overlaySpring = reduceMotion ? NO_MOTION : OVERLAY_SPRING;
  // Material translúcido: fundo semi-transparente + blur, nunca translúcido
  // claro sobre claro (o app é escuro, então o translúcido é escuro).
  const panelBg = reduceTransparency
    ? 'bg-[#0e0e0e]'
    : 'bg-[#0e0e0e]/80 backdrop-blur-xl';
  const overlayBg = reduceTransparency
    ? 'bg-[#262626]'
    : 'bg-[#262626]/80 backdrop-blur-md';

  // Detecta o editor pronto: o app remove #photocraft_loading quando inicia.
  // Se o elemento continuar lá após o timeout, a carga travou -> tela de erro do wrapper.
  // Cuidado: antes do iframe navegar, contentDocument é about:blank (sem o
  // elemento) — só vale como "pronto" quando o documento já é o /photocraft/.
  useEffect(() => {
    if (status !== 'loading') return;
    const startedAt = Date.now();
    const timer = window.setInterval(() => {
      try {
        const doc = iframeRef.current?.contentDocument;
        if (doc && doc.URL && !doc.URL.startsWith('about:')) {
          const stopped = doc.getElementById('photocraft_stopped');
          if (stopped && !stopped.hasAttribute('hidden')) {
            setLoadError('O PhotoGency parou durante a inicialização.');
            setStatus('error');
            return;
          }
          if (!doc.getElementById('photocraft_loading')) {
            setStatus('ready');
            return;
          }
        }
      } catch {
        // Iframe ainda sem documento acessível — continua aguardando.
      }
      if (Date.now() - startedAt > LOAD_TIMEOUT_MS) {
        setLoadError(
          'O PhotoGency não terminou de carregar. Pode ser a rede, o navegador sem WebGPU/WebGL2, ou os arquivos do editor.'
        );
        setStatus('error');
      }
    }, POLL_MS);
    return () => window.clearInterval(timer);
  }, [status, iframeKey, iframeSrc]);

  // "Meus projetos": sonda o Storage e assina a lista do workspace.
  useEffect(() => {
    if (!workspaceUid) {
      setStorageAvailable(false);
      return;
    }
    let cancelled = false;
    probePhotogencyStorage(workspaceUid).then((ok) => {
      if (!cancelled) setStorageAvailable(ok);
    });
    const unsub = subscribePhotogencyProjects(workspaceUid, setProjects, () => {
      if (!cancelled) setPanelError('Não foi possível carregar a lista de projetos.');
    });
    return () => {
      cancelled = true;
      unsub();
    };
  }, [workspaceUid]);

  // Ponte postMessage (F5, §3.5): o editor dentro do iframe pede lista, save,
  // load e conta. Só responde mensagens da mesma origem com o prefixo
  // `photogency:`; sem workspace, as perguntas ficam sem resposta e o editor
  // falha honestamente após 10 s ("Meus projetos indisponível").
  useEffect(() => {
    if (!workspaceUid) return;
    const onMessage = async (event: MessageEvent) => {
      if (event.origin !== window.location.origin) return;
      const data = event.data as any;
      if (!data || typeof data !== 'object' || typeof data.type !== 'string') return;
      if (!data.type.startsWith('photogency:')) return;
      const target = iframeRef.current?.contentWindow;
      if (!target) return;
      const reply = (payload: Record<string, unknown>) =>
        target.postMessage({ type: 'photogency:response', id: data.id, ...payload }, window.location.origin);
      const unavailable = () =>
        reply({ ok: false, error: 'Meus projetos indisponível — salve no notebook' });
      try {
        switch (data.type) {
          case 'photogency:list': {
            const list = await listarPhotogencyProjectsOnce(workspaceUid);
            reply({
              ok: true,
              projects: list.map((p) => ({
                id: p.id,
                nome: p.nome,
                sizeBytes: p.sizeBytes,
                updatedAt: p.updatedAt,
              })),
            });
            break;
          }
          case 'photogency:save': {
            const bytes = data.bytes;
            const isBytes = bytes instanceof Uint8Array || bytes instanceof ArrayBuffer;
            if (!userProfile || typeof data.name !== 'string' || !isBytes) {
              unavailable();
              break;
            }
            const raw = bytes instanceof ArrayBuffer ? new Uint8Array(bytes) : bytes;
            const nome = photogencyBaseName(data.name);
            const existing = projects.find(
              (p) => p.nome.toLowerCase() === nome.toLowerCase()
            );
            await guardarPhotogencyProject({
              workspaceUid,
              file: new File([raw], data.name),
              nome,
              profile: userProfile,
              existingProjectId: existing?.id,
            });
            reply({ ok: true });
            break;
          }
          case 'photogency:load': {
            const project = projects.find((p) => p.id === data.projectId);
            if (!project) {
              reply({ ok: false, error: 'Projeto não encontrado.' });
              break;
            }
            const bytes = await baixarPhotogencyProjectBytes(project);
            reply({ ok: true, bytes });
            break;
          }
          case 'photogency:whoami': {
            reply({
              ok: true,
              name: userProfile?.name || userProfile?.email || 'Usuário',
              email: userProfile?.email || '',
            });
            break;
          }
          default:
            break;
        }
      } catch (err) {
        console.warn('[PhotoGency] Ponte falhou:', err);
        unavailable();
      }
    };
    window.addEventListener('message', onMessage);
    return () => window.removeEventListener('message', onMessage);
  }, [workspaceUid, projects, userProfile]);

  const retryIframe = useCallback((src?: string) => {
    if (src) setIframeSrc(src);
    setLoadError(null);
    setStatus('loading');
    setIframeKey((k) => k + 1);
  }, []);

  const handleFilePicked = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    if (!photogencyFormatoOf(file.name)) {
      setPanelError('Escolha um arquivo .pcraft ou .psd baixado do editor.');
      return;
    }
    setPanelError(null);
    setPendingFile(file);
    setPendingName(photogencyBaseName(file.name));
  };

  const handleGuardar = async () => {
    if (!pendingFile || !workspaceUid || !userProfile) return;
    const nome = pendingName.trim() || photogencyBaseName(pendingFile.name);
    const existing = projects.find((p) => p.nome.toLowerCase() === nome.toLowerCase());
    setPanelBusy(true);
    setPanelError(null);
    try {
      await guardarPhotogencyProject({
        workspaceUid,
        file: pendingFile,
        nome,
        profile: userProfile,
        existingProjectId: existing?.id,
      });
      setPendingFile(null);
      setPendingName('');
    } catch (err: any) {
      setPanelError(err?.message || 'Não foi possível guardar o projeto.');
    } finally {
      setPanelBusy(false);
    }
  };

  const handleBaixar = async (project: PhotogencyProject) => {
    setPanelError(null);
    try {
      await baixarPhotogencyProject(project);
    } catch (err: any) {
      setPanelError('Não foi possível baixar o arquivo — tente de novo.');
    }
  };

  const handleExcluir = async (project: PhotogencyProject) => {
    if (confirmDeleteId !== project.id) {
      setConfirmDeleteId(project.id);
      return;
    }
    setConfirmDeleteId(null);
    if (!workspaceUid) return;
    setPanelBusy(true);
    try {
      await excluirPhotogencyProject(workspaceUid, project);
    } catch (err: any) {
      setPanelError('Não foi possível excluir o projeto.');
    } finally {
      setPanelBusy(false);
    }
  };

  return (
    <div className="space-y-4">
      {/* Cabeçalho da tela */}
      <div className={`${panelBg} border border-neutral-800 rounded-3xl p-6`}>
        <div className="flex items-center gap-2.5">
          <div className="w-9 h-9 rounded-xl bg-gradient-to-tr from-lime-500 to-emerald-600 flex items-center justify-center text-white shadow-lg shadow-lime-500/20">
            <ImageIcon className="w-5 h-5 stroke-[2.2]" />
          </div>
          <h2 className="text-xl font-black text-white tracking-tight">PhotoGency</h2>
        </div>
        <p className="text-xs text-neutral-400 max-w-2xl mt-2">{AVISO_HONESTO}</p>
        <p className="text-[11px] text-neutral-500 mt-2">{CREDITO}</p>
      </div>

      {/* Meus projetos (Fluxo B, §3.5) */}
      <div className={`${panelBg} border border-neutral-800 rounded-3xl p-6`}>
        <div className="flex items-center justify-between gap-3 flex-wrap">
          <div className="flex items-center gap-2.5">
            <FolderOpen className="w-5 h-5 text-neutral-300" />
            <h3 className="text-sm font-black text-white">Meus projetos</h3>
            <button
              onClick={() => setPanelOpen((o) => !o)}
              aria-label={panelOpen ? 'Fechar Meus projetos' : 'Abrir Meus projetos'}
              className={`p-1.5 rounded-lg hover:bg-neutral-800 text-neutral-400 cursor-pointer ${PRESS}`}
            >
              <ChevronDown
                className={`w-4 h-4 transition-transform duration-[120ms] ${panelOpen ? '' : '-rotate-90'}`}
              />
            </button>
          </div>
          {storageAvailable !== false && (
            <button
              onClick={() => fileInputRef.current?.click()}
              disabled={panelBusy || !workspaceUid}
              className={`px-4 py-2.5 rounded-xl bg-white hover:bg-neutral-200 text-black font-black text-xs flex items-center gap-2 cursor-pointer disabled:opacity-50 ${PRESS}`}
            >
              <Upload className="w-4 h-4 stroke-[3]" />
              <span>Guardar projeto</span>
            </button>
          )}
        </div>

        <input
          ref={fileInputRef}
          type="file"
          accept=".pcraft,.psd"
          className="hidden"
          onChange={handleFilePicked}
        />

        <AnimatePresence initial={false}>
          {panelOpen && (
            <motion.div
              key="meus-projetos"
              initial={{ height: 0, opacity: 0 }}
              animate={{ height: 'auto', opacity: 1 }}
              exit={{ height: 0, opacity: 0 }}
              transition={panelSpring}
              className="overflow-hidden"
            >
        {storageAvailable === false && (
          <p className="text-xs text-amber-300 bg-amber-500/10 border border-amber-500/30 rounded-xl px-3 py-2.5 mt-4">
            Guardar em Meus projetos indisponível — salve no notebook
          </p>
        )}

        {storageAvailable === null && (
          <p className="text-xs text-neutral-500 mt-4">Verificando o armazenamento…</p>
        )}

        {pendingFile && (
          <div className="mt-4 bg-neutral-900 border border-neutral-800 rounded-2xl p-4 space-y-3">
            <p className="text-xs text-neutral-300">
              Guardar <span className="font-bold text-white">{pendingFile.name}</span> (
              {formatPhotogencySize(pendingFile.size)}) em Meus projetos.
            </p>
            <div className="flex items-center gap-2 flex-wrap">
              <input
                value={pendingName}
                onChange={(e) => setPendingName(e.target.value)}
                placeholder="Nome do projeto"
                className="flex-1 min-w-[180px] px-3 py-2.5 rounded-xl bg-neutral-950 border border-neutral-800 text-white text-xs font-bold outline-none focus:border-neutral-600"
              />
              <button
                onClick={handleGuardar}
                disabled={panelBusy}
                className={`px-4 py-2.5 rounded-xl bg-white hover:bg-neutral-200 text-black font-black text-xs flex items-center gap-2 cursor-pointer disabled:opacity-50 ${PRESS}`}
              >
                <Check className="w-4 h-4 stroke-[3]" />
                <span>{panelBusy ? 'Guardando…' : 'Guardar'}</span>
              </button>
              <button
                onClick={() => {
                  setPendingFile(null);
                  setPendingName('');
                }}
                className={`px-3 py-2.5 rounded-xl bg-neutral-900 hover:bg-neutral-800 text-neutral-300 border border-neutral-800 font-bold text-xs flex items-center gap-2 cursor-pointer ${PRESS}`}
              >
                <X className="w-4 h-4" />
                <span>Cancelar</span>
              </button>
            </div>
            <p className="text-[11px] text-neutral-500">
              Reabrir depois: clique em &ldquo;Baixar arquivo&rdquo; e abra no editor com File ›
              Open. Guardar de novo com o mesmo nome sobrescreve o projeto.
            </p>
          </div>
        )}

        {panelError && (
          <p className="text-xs text-red-300 bg-red-500/10 border border-red-500/30 rounded-xl px-3 py-2.5 mt-4">
            {panelError}
          </p>
        )}

        {storageAvailable !== false && projects.length === 0 && !pendingFile && (
          <p className="text-xs text-neutral-500 mt-4">
            Nenhum projeto guardado ainda. Edite no PhotoGency, baixe o .pcraft ou PSD
            (File › Save) e guarde aqui para retomar depois.
          </p>
        )}

        {projects.length > 0 && (
          <ul
            className={`mt-4 space-y-2 max-h-80 overflow-y-auto pr-1 ${
              projects.length > 4
                ? '[mask-image:linear-gradient(to_bottom,transparent,black_24px,black_calc(100%-24px),transparent)]'
                : ''
            }`}
          >
            {projects.map((project) => (
              <li
                key={project.id}
                className="flex items-center gap-3 bg-neutral-900 border border-neutral-800 rounded-2xl px-4 py-3 flex-wrap"
              >
                <div className="w-10 h-10 rounded-xl bg-neutral-800 flex items-center justify-center shrink-0">
                  <ImageIcon className="w-5 h-5 text-neutral-400" />
                </div>
                <div className="flex-1 min-w-[140px]">
                  <p className="text-sm font-bold text-white truncate">{project.nome}</p>
                  <p className="text-[11px] text-neutral-500">
                    {project.formato.toUpperCase()} · {formatPhotogencySize(project.sizeBytes)} ·{' '}
                    atualizado em {formatPhotogencyDate(project.updatedAt)}
                  </p>
                </div>
                <button
                  onClick={() => handleBaixar(project)}
                  disabled={panelBusy}
                  className={`px-3 py-2 rounded-xl bg-neutral-800 hover:bg-neutral-700 text-white border border-neutral-700 font-bold text-xs flex items-center gap-2 cursor-pointer disabled:opacity-50 ${PRESS}`}
                >
                  <Download className="w-4 h-4" />
                  <span>Baixar arquivo</span>
                </button>
                <button
                  onClick={() => handleExcluir(project)}
                  disabled={panelBusy}
                  className={`px-3 py-2 rounded-xl font-bold text-xs flex items-center gap-2 cursor-pointer disabled:opacity-50 ${PRESS} ${
                    confirmDeleteId === project.id
                      ? 'bg-red-600 text-white'
                      : 'bg-neutral-900 hover:bg-neutral-800 text-red-300 border border-neutral-800'
                  }`}
                >
                  <Trash2 className="w-4 h-4" />
                  <span>
                    {confirmDeleteId === project.id ? 'Confirmar exclusão?' : 'Excluir'}
                  </span>
                </button>
              </li>
            ))}
          </ul>
        )}
            </motion.div>
          )}
        </AnimatePresence>
      </div>

      {/* Editor embutido */}
      <div className={`${panelBg} border border-neutral-800 rounded-3xl p-4`}>
        <div className="flex items-center justify-between gap-3 flex-wrap px-2 pb-3">
          <p className="text-xs text-neutral-400">
            {status === 'ready'
              ? 'Editor pronto — clique dentro dele para os atalhos funcionarem.'
              : status === 'error'
                ? 'O editor não carregou.'
                : TEXTO_CARREGANDO}
          </p>
          <a
            href="/photocraft/"
            target="_blank"
            rel="noopener noreferrer"
            className={`text-xs font-bold text-neutral-300 hover:text-white flex items-center gap-1.5 ${PRESS}`}
          >
            <ExternalLink className="w-3.5 h-3.5" />
            <span>Abrir em tela cheia</span>
          </a>
        </div>

        <div className="relative">
          <AnimatePresence>
            {status === 'loading' && (
              <motion.div
                key="loading"
                initial={{ opacity: 0, scale: 0.97, filter: 'blur(6px)' }}
                animate={{ opacity: 1, scale: 1, filter: 'blur(0px)' }}
                exit={{ opacity: 0, scale: 0.97, filter: 'blur(6px)' }}
                transition={overlaySpring}
                className={`absolute inset-0 z-10 flex flex-col items-center justify-center gap-3 ${overlayBg} rounded-2xl text-center px-4`}
              >
                <RefreshCw className="w-6 h-6 text-neutral-400 animate-spin" />
                <p className="text-sm text-neutral-300 max-w-md">{TEXTO_CARREGANDO}</p>
              </motion.div>
            )}

            {status === 'error' && (
              <motion.div
                key="error"
                initial={{ opacity: 0, scale: 0.97, filter: 'blur(6px)' }}
                animate={{ opacity: 1, scale: 1, filter: 'blur(0px)' }}
                exit={{ opacity: 0, scale: 0.97, filter: 'blur(6px)' }}
                transition={overlaySpring}
                className={`absolute inset-0 z-10 flex flex-col items-center justify-center gap-3 ${overlayBg} rounded-2xl text-center px-4 py-8`}
              >
                <AlertTriangle className="w-6 h-6 text-amber-300" />
                <p className="text-sm font-bold text-white">O PhotoGency não carregou.</p>
                <p className="text-xs text-neutral-400 max-w-md">{loadError}</p>
                <div className="flex items-center gap-2 flex-wrap justify-center">
                  <button
                    onClick={() => retryIframe()}
                    className={`px-4 py-2.5 rounded-xl bg-white hover:bg-neutral-200 text-black font-black text-xs flex items-center gap-2 cursor-pointer ${PRESS}`}
                  >
                    <RefreshCw className="w-4 h-4 stroke-[3]" />
                    <span>Tentar de novo</span>
                  </button>
                  <button
                    onClick={() => retryIframe('/photocraft/?webgl')}
                    className={`px-4 py-2.5 rounded-xl bg-neutral-800 hover:bg-neutral-700 text-white border border-neutral-700 font-black text-xs cursor-pointer ${PRESS}`}
                  >
                    Abrir com WebGL2 (?webgl)
                  </button>
                  <button
                    onClick={() => retryIframe('/photocraft/?cpu')}
                    className={`px-4 py-2.5 rounded-xl bg-neutral-800 hover:bg-neutral-700 text-white border border-neutral-700 font-black text-xs cursor-pointer ${PRESS}`}
                  >
                    Abrir com CPU (?cpu)
                  </button>
                </div>
              <p className="text-xs text-neutral-500">
                Ou{' '}
                <a
                  href="/photocraft/"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-neutral-300 underline"
                >
                  abra o editor em tela cheia
                </a>{' '}
                — e{' '}
                {onBackToHub ? (
                  <button onClick={onBackToHub} className="text-neutral-300 underline cursor-pointer">
                    volte para Designer e aprovações
                  </button>
                ) : (
                  'volte para Designer e aprovações'
                )}
                .
              </p>
              </motion.div>
            )}
          </AnimatePresence>

          <iframe
            key={iframeKey}
            ref={iframeRef}
            src={iframeSrc}
            title="PhotoGency"
            allow="fullscreen; clipboard-read; clipboard-write"
            allowFullScreen
            sandbox="allow-scripts allow-same-origin allow-downloads allow-popups"
            className="w-full rounded-2xl border border-neutral-800 bg-black block"
            style={{ height: 720, minHeight: 720 }}
          />
        </div>
      </div>
    </div>
  );
};
