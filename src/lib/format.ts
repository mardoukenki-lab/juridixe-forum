export const LEGAL_DOMAINS = [
  'Droit du travail',
  'Immobilier & Foncier',
  'Droit des sociétés OHADA',
  'Divorce & Famille',
  'Successions',
  'Droit pénal',
  'Fiscalité UEMOA',
] as const;

export const IVORIAN_CITIES = [
  'Abidjan — Plateau',
  'Abidjan — Cocody',
  'Abidjan — Marcory',
  'Abidjan — Yopougon',
  'Bouaké',
  'Yamoussoukro',
  'San-Pédro',
  'Korhogo',
] as const;

export function formatFcfa(amount: number): string {
  return `${new Intl.NumberFormat('fr-FR').format(amount)} FCFA`;
}

export function formatRelativeDateFr(isoDate: string): string {
  const date = new Date(isoDate);
  const diffMs = Date.now() - date.getTime();
  const mins = Math.floor(diffMs / 60000);
  if (mins < 1) return 'À l’instant';
  if (mins < 60) return `Il y a ${mins} min`;
  const hours = Math.floor(mins / 60);
  if (hours < 24) return `Il y a ${hours} h`;
  const days = Math.floor(hours / 24);
  if (days === 1) return 'Hier';
  if (days < 30) return `Il y a ${days} j`;
  return date.toLocaleDateString('fr-FR', { day: '2-digit', month: 'short', year: 'numeric' });
}

export function getInitials(fullName: string): string {
  const clean = fullName.replace(/^Me\s+/i, '').trim();
  const parts = clean.split(/\s+/).filter(Boolean);
  if (parts.length === 0) return 'JX';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}
