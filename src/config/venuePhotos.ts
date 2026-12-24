/**
 * Pictures for venues in the live feed, by their slug: a photo for the large card, or a logo for a venue whose feed has
 * none. Add one only with the venue's approval. A venue that isn't listed shows what the feed has.
 */
export const venuePhotos: Record<string, { photo?: { src: string; width: number; height: number; alt: string }; logo?: string }> = {
  leonards: {
    photo: { src: '/home/leonards.webp', width: 1100, height: 827, alt: 'The covered blue courts at Leonard’s Pickleball' },
  },
  'three-s-paddle-court': { logo: '/home/three-s.webp' },
}
