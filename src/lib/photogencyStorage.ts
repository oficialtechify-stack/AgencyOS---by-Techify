/**
 * photogencyStorage.ts — "Meus projetos" (Fluxo B, §3.5 do plano PhotoGency).
 *
 * O editor PhotoCraft (build web estático) NÃO tem autosave nem nuvem:
 * Save/Export são downloads do navegador (Fluxo A). O "deixar salvo ali
 * dentro" é escopo novo, fora do iframe, feito aqui:
 *
 *   1. A Vi baixa o .pcraft (ou PSD) no notebook — Fluxo A.
 *   2. Clica "Guardar projeto", escolhe o arquivo no file picker.
 *   3. Upload para o Firebase Storage em
 *      photogency/{agencyOwnerUid}/{projectId}/{nome-arquivo}
 *      + metadados no Firestore em
 *      users/{agencyOwnerUid}/photogencyProjects/{projectId}.
 *   4. Reabrir = download + File › Open no editor, OU direto pela ponte
 *      postMessage (F5): o editor pede a lista (`photogency:list`) e abre o
 *      projeto (`photogency:load`, bytes via `baixarPhotogencyProjectBytes`).
 *      Salvar da barra do editor (`photogency:save`) guarda com
 *      `new File([bytes], nome)` e re-guardar com o mesmo nome sobrescreve.
 *   5. Re-guardar com o mesmo nome sobrescreve o mesmo caminho e atualiza
 *      updatedAt + sizeBytes (sem histórico de versões nesta entrega).
 *
 * A lista é do workspace (agencyOwnerUid), não da pessoa: Rick e Vi veem
 * a mesma lista. Fallback (§3.5 passo 9): se o Storage estiver indisponível
 * em runtime (bucket não habilitado, regras não publicadas), o painel mostra
 * "Guardar em Meus projetos indisponível — salve no notebook" e só o
 * Fluxo A funciona.
 */
import {
  ref,
  uploadBytes,
  getBytes,
  getDownloadURL,
  deleteObject,
  list,
} from 'firebase/storage';
import {
  doc,
  setDoc,
  updateDoc,
  deleteDoc,
  collection,
  query,
  orderBy,
  onSnapshot,
  getDocs,
} from 'firebase/firestore';
import { auth, db, storage } from './firebase';
import type { FirestoreUserProfile } from './firebase';

export type PhotogencyFormato = 'pcraft' | 'psd';

export interface PhotogencyProject {
  id: string;
  nome: string;
  createdAt: number;
  updatedAt: number;
  sizeBytes: number;
  storagePath: string;
  formato: PhotogencyFormato;
  criadoPorUid: string;
  criadoPorNome: string;
  thumbnailPath?: string;
}

/** UID do workspace: dono da agência; funcionário usa o agencyOwnerUid dele. */
export function resolvePhotogencyWorkspaceUid(
  profile: FirestoreUserProfile | null
): string | null {
  if (!profile) return null;
  return profile.agencyOwnerUid || profile.uid || null;
}

export function photogencyFormatoOf(fileName: string): PhotogencyFormato | null {
  const lower = fileName.toLowerCase();
  if (lower.endsWith('.pcraft')) return 'pcraft';
  if (lower.endsWith('.psd')) return 'psd';
  return null;
}

export function photogencyBaseName(fileName: string): string {
  return fileName.replace(/\.(pcraft|psd)$/i, '');
}

function newProjectId(): string {
  if (typeof crypto !== 'undefined' && 'randomUUID' in crypto) {
    return crypto.randomUUID();
  }
  return `proj-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}

/**
 * Sonda se o Storage está usável em runtime. list() num prefixo vazio
 * funciona quando o bucket existe e as regras permitem; se o bucket não
 * foi habilitado no console, devolve storage/bucket-not-found.
 * Devolve true = usável, false = indisponível (fallback do §3.5 passo 9).
 */
export async function probePhotogencyStorage(
  workspaceUid: string
): Promise<boolean> {
  try {
    await list(ref(storage, `photogency/${workspaceUid}`), { maxResults: 1 });
    return true;
  } catch (err: any) {
    console.warn('[PhotoGency] Storage indisponível:', err?.code || err?.message || err);
    return false;
  }
}

/** Assina a lista de projetos do workspace, ordenada por atualização (mais recente primeiro). */
export function subscribePhotogencyProjects(
  workspaceUid: string,
  onData: (projects: PhotogencyProject[]) => void,
  onError?: (err: any) => void
): () => void {
  const q = query(
    collection(db, 'users', workspaceUid, 'photogencyProjects'),
    orderBy('updatedAt', 'desc')
  );
  return onSnapshot(
    q,
    (snap) => {
      const items: PhotogencyProject[] = [];
      snap.forEach((d) => items.push({ id: d.id, ...(d.data() as any) }));
      onData(items);
    },
    (err) => {
      console.warn('[PhotoGency] Erro ao listar projetos:', err?.message || err);
      if (onError) onError(err);
    }
  );
}

/**
 * Lista de projetos em uma só leitura (para a ponte postMessage — o editor
 * pede `photogency:list` e recebe os projetos sem assinar o Firestore).
 */
export async function listarPhotogencyProjectsOnce(
  workspaceUid: string
): Promise<PhotogencyProject[]> {
  const q = query(
    collection(db, 'users', workspaceUid, 'photogencyProjects'),
    orderBy('updatedAt', 'desc')
  );
  const snap = await getDocs(q);
  const items: PhotogencyProject[] = [];
  snap.forEach((d) => items.push({ id: d.id, ...(d.data() as any) }));
  return items;
}

export interface GuardarProjetoInput {
  workspaceUid: string;
  file: File;
  nome: string;
  profile: FirestoreUserProfile;
  /** Re-guardar: sobrescreve o projeto existente com este id. */
  existingProjectId?: string;
}

/**
 * Guarda (ou re-guarda) um projeto: upload no Storage + metadados no Firestore.
 * Re-guardar com o mesmo nome de arquivo sobrescreve o mesmo caminho.
 */
export async function guardarPhotogencyProject(
  input: GuardarProjetoInput
): Promise<PhotogencyProject> {
  const formato = photogencyFormatoOf(input.file.name);
  if (!formato) {
    throw new Error('Formato não suportado — escolha um arquivo .pcraft ou .psd.');
  }
  const projectId = input.existingProjectId || newProjectId();
  const storagePath = `photogency/${input.workspaceUid}/${projectId}/${input.file.name}`;
  const now = Date.now();

  await uploadBytes(ref(storage, storagePath), input.file);

  const docRef = doc(db, 'users', input.workspaceUid, 'photogencyProjects', projectId);
  if (input.existingProjectId) {
    await updateDoc(docRef, {
      nome: input.nome,
      updatedAt: now,
      sizeBytes: input.file.size,
      storagePath,
      formato,
    });
  } else {
    await setDoc(docRef, {
      nome: input.nome,
      createdAt: now,
      updatedAt: now,
      sizeBytes: input.file.size,
      storagePath,
      formato,
      criadoPorUid: auth.currentUser?.uid || input.profile.uid,
      criadoPorNome: input.profile.name || input.profile.email || 'Usuário',
    });
  }

  return {
    id: projectId,
    nome: input.nome,
    createdAt: input.existingProjectId ? now : now,
    updatedAt: now,
    sizeBytes: input.file.size,
    storagePath,
    formato,
    criadoPorUid: auth.currentUser?.uid || input.profile.uid,
    criadoPorNome: input.profile.name || input.profile.email || 'Usuário',
  };
}

/** Baixa o arquivo do projeto (download do navegador — Fluxo A de reabertura). */
export async function baixarPhotogencyProject(
  project: PhotogencyProject
): Promise<void> {
  const url = await getDownloadURL(ref(storage, project.storagePath));
  const fileName = project.storagePath.split('/').pop() || `${project.nome}.pcraft`;
  const a = document.createElement('a');
  a.href = url;
  a.download = fileName;
  a.target = '_blank';
  a.rel = 'noopener noreferrer';
  document.body.appendChild(a);
  a.click();
  a.remove();
}

/**
 * Baixa os bytes de um projeto (para a ponte postMessage — o editor abre o
 * projeto direto com `photogency:load`, sem passar pelo file picker).
 */
export async function baixarPhotogencyProjectBytes(
  project: PhotogencyProject
): Promise<Uint8Array> {
  // getBytes devolve ArrayBuffer nesta versão do SDK; a ponte postMessage
  // manda Uint8Array (structured clone) para o editor.
  return new Uint8Array(await getBytes(ref(storage, project.storagePath)));
}

/** Exclui o projeto: apaga o arquivo no Storage + o documento no Firestore. */
export async function excluirPhotogencyProject(
  workspaceUid: string,
  project: PhotogencyProject
): Promise<void> {
  try {
    await deleteObject(ref(storage, project.storagePath));
  } catch (err: any) {
    // Se o arquivo já não existe no Storage, ainda remove o documento.
    if (err?.code !== 'storage/object-not-found') throw err;
  }
  await deleteDoc(doc(db, 'users', workspaceUid, 'photogencyProjects', project.id));
}

export function formatPhotogencySize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export function formatPhotogencyDate(ts: number): string {
  try {
    return new Date(ts).toLocaleDateString('pt-BR', {
      day: '2-digit',
      month: '2-digit',
      year: 'numeric',
    });
  } catch {
    return '';
  }
}
