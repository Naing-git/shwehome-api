import crypto from 'node:crypto';

export function generateListingSlug(title: string): string {
  const base = title
    .toLowerCase()
    .replace(/[^a-z0-9\s-]/g, '')
    .trim()
    .replace(/\s+/g, '-')
    .replace(/-+/g, '-')
    .slice(0, 64);

  const suffix = crypto.randomBytes(3).toString('hex');
  return `${base || 'property'}-${suffix}`;
}
