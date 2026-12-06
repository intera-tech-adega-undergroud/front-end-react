// Categorias de produto (enum do back) e rótulos usados nas telas.
export const CATEGORIAS = {
  BEBIDA_UNIDADE: 'Bebida unidade',
  BEBIDA_FRACIONADA: 'Dose (fracionada)',
  DIVERSOS: 'Diversos',
  DRINK: 'Drink',
  COMBO: 'Combo',
}

export const categoriaDe = (produto) => produto?.categoria?.categoria ?? ''

// Código desconhecido: BEBIDA_NOVA -> "Bebida nova"
export function rotuloCategoria(codigo) {
  if (!codigo) return '—'
  if (CATEGORIAS[codigo]) return CATEGORIAS[codigo]
  const texto = String(codigo).replace(/_/g, ' ').toLowerCase()
  return texto.charAt(0).toUpperCase() + texto.slice(1)
}
