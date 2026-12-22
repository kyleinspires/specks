// Which features are unlocked. In version 1 everything is free, so this
// always says yes. Later, paid features can be switched here in one place.
//
// Features:
//   extraSpecies  more than 6 species in a dish
//   lab           the Lab drawer
//   creaturePacks the Founder species pack in My Collection
//   hdClip        720p video clips (otherwise 480p)

export const FEATURES = ['extraSpecies', 'lab', 'creaturePacks', 'hdClip'];

export function isUnlocked(feature) {
  return true;
}
