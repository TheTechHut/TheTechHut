/* Africa's 54 countries: their names, how a job's location names them, and which one a visitor is in.
 *
 * One list for the whole site, the Worker and the emails, so they always agree:
 *   the pages       window.TTHPlaces
 *   Node, Worker    require('…/places.js')
 *   Python emails   scripts/places.py reads the two lists below, so keep them valid JSON.
 *
 * of('Kigali, Rwanda; Nairobi')  -> ['KE', 'RW']      of('Africa') -> ['*'] (open across Africa)      of('Remote') -> []
 */
(function (root, factory) {
  var api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.TTHPlaces = api;
})(typeof self !== 'undefined' ? self : this, function () {
  // code, name, the name as it reads after "from" when that differs, time zone cities
  var COUNTRIES = [
    ["DZ", "Algeria", "", "Algiers"], ["AO", "Angola", "", "Luanda"], ["BJ", "Benin", "", "Porto-Novo"], ["BW", "Botswana", "", "Gaborone"],
    ["BF", "Burkina Faso", "", "Ouagadougou"], ["BI", "Burundi", "", "Bujumbura"], ["CV", "Cabo Verde", "", "Cape_Verde"], ["CM", "Cameroon", "", "Douala"],
    ["CF", "Central African Republic", "the Central African Republic", "Bangui"], ["TD", "Chad", "", "Ndjamena"], ["KM", "Comoros", "the Comoros", "Comoro"],
    ["CG", "Congo (Brazzaville)", "Congo", "Brazzaville"], ["CI", "Côte d’Ivoire", "", "Abidjan"], ["DJ", "Djibouti", "", "Djibouti"], ["CD", "DR Congo", "", "Kinshasa Lubumbashi"],
    ["EG", "Egypt", "", "Cairo"], ["GQ", "Equatorial Guinea", "", "Malabo"], ["ER", "Eritrea", "", "Asmara Asmera"], ["SZ", "Eswatini", "", "Mbabane"],
    ["ET", "Ethiopia", "", "Addis_Ababa"], ["GA", "Gabon", "", "Libreville"], ["GM", "Gambia", "The Gambia", "Banjul"], ["GH", "Ghana", "", "Accra"],
    ["GN", "Guinea", "", "Conakry"], ["GW", "Guinea-Bissau", "", "Bissau"], ["KE", "Kenya", "", "Nairobi"], ["LS", "Lesotho", "", "Maseru"], ["LR", "Liberia", "", "Monrovia"],
    ["LY", "Libya", "", "Tripoli"], ["MG", "Madagascar", "", "Antananarivo"], ["MW", "Malawi", "", "Blantyre"], ["ML", "Mali", "", "Bamako Timbuktu"],
    ["MR", "Mauritania", "", "Nouakchott"], ["MU", "Mauritius", "", "Mauritius"], ["MA", "Morocco", "", "Casablanca"], ["MZ", "Mozambique", "", "Maputo"],
    ["NA", "Namibia", "", "Windhoek"], ["NE", "Niger", "", "Niamey"], ["NG", "Nigeria", "", "Lagos"], ["RW", "Rwanda", "", "Kigali"],
    ["ST", "São Tomé and Príncipe", "", "Sao_Tome"], ["SN", "Senegal", "", "Dakar"], ["SC", "Seychelles", "", "Mahe"], ["SL", "Sierra Leone", "", "Freetown"],
    ["SO", "Somalia", "", "Mogadishu"], ["ZA", "South Africa", "", "Johannesburg"], ["SS", "South Sudan", "", "Juba"], ["SD", "Sudan", "", "Khartoum"],
    ["TZ", "Tanzania", "", "Dar_es_Salaam"], ["TG", "Togo", "", "Lome"], ["TN", "Tunisia", "", "Tunis"], ["UG", "Uganda", "", "Kampala"], ["ZM", "Zambia", "", "Lusaka"], ["ZW", "Zimbabwe", "", "Harare"]
  ];
  // Whole words in a location (lower case, no accents), tried in this order; a match is used up, so "South Sudan" is never also "Sudan".
  var WORDS = [
    ["", "papua new guinea|alexandria,? (?:va|virginia|la|louisiana|mn|ky|nh|on|nsw)|cairo,? (?:ga|georgia|il|ny)|lagos,? (?:faro|portugal)"],
    ["CF", "central african republic|bangui"], ["ZA", "south africa|sudafrica|johannesburg|joburg|cape town|durban|pretoria|tshwane|stellenbosch|centurion|sandton|midrand|roodepoort|randburg|bloemfontein|gqeberha|port elizabeth|polokwane|nelspruit|mbombela|rustenburg|pietermaritzburg|western cape|eastern cape|northern cape|gauteng|kwazulu.natal|limpopo|mpumalanga"],
    ["SS", "south sudan|juba|malakal|bentiu"], ["GQ", "equatorial guinea|malabo"], ["GW", "guinea.bissau"], ["CD", "democratic republic of (?:the )?congo|congo,? (?:the )?dem[a-z.]*(?: republic(?: of(?: the)?)?)?|dr ?congo|drc|congo.kinshasa|kinshasa|lubumbashi|goma|bukavu|kolwezi"],
    ["CG", "republic of (?:the )?congo|congo.brazzaville|brazzaville|pointe.noire"], ["CD", "congo"],
    ["NG", "nigeria|lagos|abuja|benin city|port harcourt|ibadan|kano|kaduna|enugu|ilorin|abeokuta|akure|ondo|ekiti|osun|osogbo|oyo|ogun|kwara|anambra|awka|onitsha|asaba|warri|owerri|uyo|calabar|jos|minna|lafia|lokoja|lekki|ikeja|ikoyi|victoria island|yaba|akwa ibom|bayelsa|yenagoa|benue|makurdi|nasarawa|kogi|ebonyi|abakaliki|maiduguri|sokoto|ile.ife|(?:delta|edo|imo|abia|rivers|cross river|plateau|niger|osun|borno|bauchi|gombe|taraba|adamawa|kebbi|zamfara|katsina|jigawa|yobe) state"],
    ["NE", "niger|niamey"], ["KE", "kenyan?|nairobi|mombasa|kisumu|eldoret|nakuru|nyeri|kakamega|thika|machakos|kilifi|rukanga|sagana|naivasha|malindi|ruiru|kiambu|kitale|kericho|bungoma|garissa|kajiado|homa bay|migori|busia|siaya|nanyuki|lamu|kwale|konza|kisii|narok|turkana|lodwar|voi"],
    ["DZ", "algeria|algerie|algiers|alger|oran|constantine|annaba"], ["AO", "angola|luanda|benguela|cabinda"], ["BJ", "benin|cotonou|porto.novo"], ["BW", "botswana|gaborone|francistown"], ["BF", "burkina(?: faso)?|ouagadougou|bobo.dioulasso"], ["BI", "burundi|bujumbura|gitega"],
    ["CV", "cabo verde|cape verde"], ["CM", "cameroo?u?n|cameroons?|douala|yaounde|buea"], ["TD", "chad|tchad|n.?djamena|abeche"], ["KM", "comoros|comores"], ["CI", "cote d.?.?ivoire|ivory coast|abidjan|yamoussoukro"], ["DJ", "djibouti"],
    ["EG", "egypt|cairo|giza|alexandria|sheikh zayed|maadi|new capital|smart village|mansoura|assiut"], ["ER", "eritrea|asmara"], ["SZ", "eswatini|swaziland|mbabane|manzini"], ["ET", "ethiopia|addis(?: ababa)?|hawassa|bahir dar"], ["GA", "gabon|libreville"], ["GM", "gambia|banjul"],
    ["GH", "ghana|accra|kumasi|berekuso|tema|takoradi|tamale"], ["GN", "guinea|guinee|conakry"], ["LS", "lesotho|maseru"], ["LR", "liberia|monrovia"], ["LY", "libya|benghazi"], ["MG", "madagascar|antananarivo|tamatave|toamasina"], ["MW", "malawi|lilongwe|blantyre|mzuzu"],
    ["ML", "mali|bamako|mopti"], ["MR", "mauritania|mauritanie|nouakchott"], ["MU", "mauritius|port louis|ebene|pamplemousses"], ["MA", "morocco|maroc|casablanca|rabat|marrakech|marrakesh|tangier|tanger|agadir|benguerir"], ["MZ", "mozambique|maputo|beira|nampula|tete"], ["NA", "namibia|windhoek"],
    ["RW", "rwanda|kigali"], ["ST", "sao tome"], ["SN", "senegal|dakar"], ["SC", "seychelles"], ["SL", "sierra leone|freetown"], ["SO", "somalia|somaliland|mogadishu|mogadiscio|hargeisa|garowe|baidoa|kismayo|bosaso"], ["SD", "sudan|khartoum|port sudan|kassala|gedaref|el fasher"], ["TZ", "tanzania|dar es salaam|dar es|dodoma|arusha|mwanza|zanzibar"],
    ["TG", "togo|lome"], ["TN", "tunisia|tunisie|tunis|sfax|sousse"], ["UG", "uganda|kampala|entebbe|gulu|mbarara|jinja"], ["ZM", "zambia|lusaka|ndola|kitwe"], ["ZW", "zimbabwe|harare|bulawayo"],
    ["KE UG TZ RW BI ET SS SO DJ ER", "east(?:ern)? africa"], ["NG GH SN CI ML BF NE BJ TG GN GM SL LR GW MR CV", "west(?:ern)? africa"], ["EG MA DZ TN LY SD", "north(?:ern)? africa"],
    ["ZA BW NA ZW ZM MZ MW LS SZ AO", "southern africa"], ["CM GA CG CD TD CF GQ", "central africa"], ["*", "africa"]
  ];
  // Two-letter codes some boards use. Alone, any of ours but NA ("not available"); after a town, only those that are not also a US state.
  var STATES = ' GA LA MA MS MD NE NC SC SD AL AR CO CT DE ID IL IN KS KY ME MI MN MO MT ND NM NV NH NJ OH OK OR PA RI VA VT WA WI WV WY AZ CA FL HI IA TX UT TN NY DC ';
  var BY = {}, RES = null, ZONE = {};
  COUNTRIES.forEach(function (c) { BY[c[0]] = c; c[3].split(' ').forEach(function (z) { ZONE[z] = c[0]; }); });

  function plain(s) { s = String(s || ''); if (s.normalize) s = s.normalize('NFD').replace(/[\u0300-\u036f]/g, ''); return s.toLowerCase().replace(/[\u2019\u2018]/g, "'"); }
  function of(place) {
    var raw = String(place || ''), t = plain(raw), out = [];
    if (/^[A-Z]{2}$/.test(raw.trim())) return BY[raw.trim()] && raw.trim() !== 'NA' ? [raw.trim()] : [];
    if (!RES) RES = WORDS.map(function (w) { return [w[0] ? w[0].split(' ') : [], new RegExp('(^|[^a-z])(?:' + w[1] + ')(?![a-z])', 'g')]; });
    RES.forEach(function (w) {
      var had = t; t = t.replace(w[1], '$1#');
      if (t !== had) w[0].forEach(function (c) { if (out.indexOf(c) < 0) out.push(c); });
    });
    raw.replace(/,\s*([A-Z]{2})(?=\s*(?:[,;|]|$))/g, function (m, c) { if (BY[c] && STATES.indexOf(' ' + c + ' ') < 0 && c !== 'NA' && out.indexOf(c) < 0) out.push(c); return m; });
    return out;
  }
  // The countries a role on the board is in: its own list when the build wrote one, else read from its location.
  function ofJob(j) { return j.cc || (j.cc = of(j.where || j.location)); }
  function has(code) { return Object.prototype.hasOwnProperty.call(BY, code); }
  function name(code) { return has(code) ? BY[code][1] : ''; }
  function from(code) { return has(code) ? BY[code][2] || BY[code][1] : 'Africa'; }      // reads after "from" and "in"
  function inside(j, code) { return ofJob(j).indexOf(code) >= 0; }      // in the country itself
  function isIn(j, code) { var c = ofJob(j); return c.indexOf(code) >= 0 || c.indexOf('*') >= 0; }
  // Work someone in `code` can do: in their country, open across Africa, or remote from anywhere.
  function canDo(j, code) { return j.region === 'Remote' || isIn(j, code); }

  /* ---- the visitor's country, in a browser ----------------------------------------------------------
   * What they picked, then what we worked out before, then their device's time zone. A device can have the
   * wrong zone (Windows uses Johannesburg's for Zambia and Zimbabwe), so the first visit also asks our API
   * which country the connection is in. Only the country is kept, in this browser. '' is outside Africa. */
  var KEY = 'hut-place', KEEP = 14 * 864e5, now = null;
  function read() { try { var v = JSON.parse(localStorage.getItem(KEY) || 'null'); return v && (v.c === '' || has(v.c)) ? v : null; } catch (e) { return null; } }
  function write(c, picked) { now = { c: c, at: Date.now(), picked: picked ? 1 : 0, f: from(c) }; try { localStorage.setItem(KEY, JSON.stringify(now)); } catch (e) { /* private window */ } }
  function zone(z) { try { return ZONE[(z || Intl.DateTimeFormat().resolvedOptions().timeZone || '').split('/').pop()] || ''; } catch (e) { return ''; } }
  function here() { if (!now) now = read() || { c: zone(), at: 0 }; return now.c; }
  function tell(picked) { show(); document.dispatchEvent(new CustomEvent('tth:place', { detail: { country: now.c, picked: !!picked } })); }
  function set(c) { if (c !== '' && !has(c)) return; write(c, true); tell(true); }
  // Fills the words on the page that name the country, and any country picker.
  function show() {
    var c = here();
    [].forEach.call(document.querySelectorAll('[data-from]'), function (e) { var t = from(c) + (e.getAttribute('data-from') || ''); if (e.textContent !== t) e.textContent = t; if (e.closest('.lp-hero h1')) e.closest('h1').className = t.length > 17 ? 'lp-long' : ''; });
    [].forEach.call(document.querySelectorAll('[data-named]'), function (e) { e.textContent = (name(c) || 'Africa') + e.getAttribute('data-named'); });
    [].forEach.call(document.querySelectorAll('select[data-country]'), function (s) {
      if (s.options.length < 10) s.innerHTML = '<option value="">' + (s.getAttribute('data-country') || 'All of Africa') + '</option>' + COUNTRIES.slice().sort(function (a, b) { return a[1].localeCompare(b[1]); }).map(function (x) { return '<option value="' + x[0] + '">' + x[1] + '</option>'; }).join('');
      if (!s.hasAttribute('data-own')) { s.value = c; if (!s._tth) { s._tth = 1; s.addEventListener('change', function () { set(s.value); }); } }
    });
  }
  function start() {
    show();
    if (read() && (now.picked || Date.now() - now.at < KEEP)) return;
    fetch('https://api.thetechhut.co/where').then(function (r) { return r.ok ? r.json() : null; }).then(function (d) {
      if (!d || (now && now.picked)) return;
      var was = here(); write(has(d.country) ? d.country : was, false);      // a connection that looks foreign (a VPN) does not overrule the device
      if (now.c !== was) tell();
    }).catch(function () { /* the time zone will do */ });
  }
  function account() {      // a member's own choice wins, unless they picked another one here
    var A = root().TTHAccount, me = A && A.me && A.me(), c = me && me.profile && me.profile.country;
    if (has(c) && !(now && now.picked) && c !== here()) { write(c, false); tell(); }
  }
  function root() { return typeof window !== 'undefined' ? window : {}; }
  if (typeof document !== 'undefined' && document.addEventListener) {
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start); else start();
    document.addEventListener('tth:account', account);
  }
  return { COUNTRIES: COUNTRIES, of: of, ofJob: ofJob, has: has, name: name, from: from, inside: inside, isIn: isIn, canDo: canDo, zone: zone, here: here, set: set, show: show };
});
