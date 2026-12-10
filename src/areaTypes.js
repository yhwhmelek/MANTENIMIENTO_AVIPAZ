// Tipos de área de una planta (migración 026). En la base el área sigue siendo dbo.Towers / tower_id.
export const AREA_TYPES = {TORRE: 'Torre', BODEGA: 'Bodega', PLANTA_EXTERNA: 'Planta externa', SECTOR: 'Sector', OTRO: 'Otro'}
export const areaTypeLabel = type => AREA_TYPES[type] || AREA_TYPES.TORRE
