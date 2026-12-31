// A new random seed per Lounge visit, for "shuffled every visit" rows.
let seed = Math.floor(Math.random() * 1e8);
export const newVisit = () => { seed = Math.floor(Math.random() * 1e8); };
export const visitSeed = () => seed;
