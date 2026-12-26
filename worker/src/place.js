/**
 * The country a request comes from, as Cloudflare works it out, when it is one of Africa's 54;
 * '' for anywhere else. People can always choose another: on the home page, the jobs board, the
 * daily alert form and their account.
 */
import P from '../../assets/js/places.js';

export const african = (c) => (typeof c === 'string' && P.has(c) ? c : '');
export const countryOf = (req) => african((req.cf && req.cf.country) || req.headers.get('CF-IPCountry') || '');
export { P as PLACES };
