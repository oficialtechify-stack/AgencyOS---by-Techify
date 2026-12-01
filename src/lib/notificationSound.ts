// Som curto de notificação do chat (Web Audio API, sem arquivo de áudio).
//
// Regras de autoplay do navegador: um AudioContext só pode tocar depois de
// uma interação do usuário com a página. Por isso o contexto é criado (e
// retomado) no primeiro pointerdown/keydown — `ensureNotificationAudioUnlocked`
// deve ser chamado uma vez na montagem do App. Se o áudio ainda estiver
// bloqueado, `playNotificationSound` falha em silêncio: nunca quebra o app
// nem mostra erro para o usuário.

let audioCtx: AudioContext | null = null;
let unlocked = false;

function getContext(): AudioContext | null {
  try {
    if (!audioCtx) {
      const AC =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!AC) return null;
      audioCtx = new AC();
    }
    if (audioCtx.state === 'suspended') {
      void audioCtx.resume().catch(() => {});
    }
    return audioCtx.state === 'running' ? audioCtx : null;
  } catch {
    return null;
  }
}

export function ensureNotificationAudioUnlocked(): void {
  if (unlocked) return;
  unlocked = true;
  const unlock = () => {
    getContext();
  };
  window.addEventListener('pointerdown', unlock, { once: true });
  window.addEventListener('keydown', unlock, { once: true });
}

// Dois bipes curtos e discretos (880 Hz -> 1318 Hz). Nunca toca para
// mensagem enviada pelo próprio usuário — quem decide isso é o chamador.
export function playNotificationSound(): void {
  try {
    const ctx = getContext();
    if (!ctx) return;
    const notes: Array<{ freq: number; start: number; duration: number }> = [
      { freq: 880, start: 0, duration: 0.09 },
      { freq: 1318.5, start: 0.11, duration: 0.13 },
    ];
    for (const note of notes) {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.value = note.freq;
      const t0 = ctx.currentTime + note.start;
      gain.gain.setValueAtTime(0.0001, t0);
      gain.gain.exponentialRampToValueAtTime(0.08, t0 + 0.015);
      gain.gain.exponentialRampToValueAtTime(0.0001, t0 + note.duration);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(t0);
      osc.stop(t0 + note.duration + 0.02);
    }
  } catch {
    // Áudio é acessório: falhar em silêncio.
  }
}
