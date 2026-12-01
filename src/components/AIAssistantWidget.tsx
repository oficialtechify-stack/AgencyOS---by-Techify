import React from 'react';

/**
 * Bolinha do Will — o único ponto de entrada flutuante para o Will
 * (a Consultora) no painel. Abre a área de IA, onde o Will conversa.
 * Visual: o bonequinho do Will no meio do círculo, como no site oficial
 * dele — a mesma bolinha redonda, só que com o Will no lugar do robô
 * genérico. A imagem é /companion/pose-classic.webp (public/companion/
 * no repo); o fundo branco aparece atrás das partes transparentes do
 * bonequinho, como no avatar do chat do site oficial.
 */
export const AIAssistantWidget: React.FC<{onOpen: () => void}> = ({onOpen}) =>
 <button type="button" onClick={onOpen} title="Falar com o Will"
  aria-label="Falar com o Will"
  className="fixed bottom-5 right-5 z-50 w-12 h-12 rounded-full bg-white shadow-xl flex items-center justify-center overflow-hidden hover:scale-105 transition-transform ring-4 ring-black/25">
   <img src="/companion/pose-classic.webp" alt="Will" draggable={false}
    className="w-full h-full object-cover object-center" />
 </button>;
