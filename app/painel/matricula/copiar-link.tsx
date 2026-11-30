"use client";

import { useState } from "react";

export function CopiarLink({ texto }: { texto: string }) {
  const [copiado, setCopiado] = useState(false);

  async function copiar() {
    try {
      await navigator.clipboard.writeText(texto);
      setCopiado(true);
      setTimeout(() => setCopiado(false), 2500);
    } catch {
      setCopiado(false);
    }
  }

  return (
    <button type="button" onClick={copiar} className="btn btn-secondary btn-sm">
      {copiado ? "Copiado!" : "Copiar link"}
    </button>
  );
}
