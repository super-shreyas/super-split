/* Avatars. Shreyas, Karan, Priya use the Stitch 3D images. Everyone else is drawn here in SVG. */
var SS = SS || {};

SS.AVATAR_CFG = {
  arjun:  { bg: ['#4F46E5', '#7C3AED'], skin: '#C98E6B', hair: '#1B1030', style: 'short', acc: 'cap',    top: '#B8EA7C' },
  neha:   { bg: ['#6D28D9', '#312E81'], skin: '#E0A37E', hair: '#2A1538', style: 'wave',  acc: 'none',   top: '#F59E0B' },
  rohan:  { bg: ['#312E81', '#4F46E5'], skin: '#B97A56', hair: '#140B25', style: 'short', acc: 'shades', top: '#A78BFA' },
  ananya: { bg: ['#7C3AED', '#4F46E5'], skin: '#D99872', hair: '#3A1D2B', style: 'bun',   acc: 'none',   top: '#B8EA7C' },
  vikram: { bg: ['#4338CA', '#6D28D9'], skin: '#C08460', hair: '#1B1030', style: 'short', acc: 'phones', top: '#F472B6' },
  meera:  { bg: ['#5B21B6', '#3730A3'], skin: '#E6B08C', hair: '#2B1B3F', style: 'wave',  acc: 'shades', top: '#FBBF24' },
  dev:    { bg: ['#3730A3', '#7C3AED'], skin: '#A86F4D', hair: '#0F0A1E', style: 'short', acc: 'none',   top: '#34D399' },
  guest:  { bg: ['#4B4B63', '#2B2B3F'], skin: '#C9B5A3', hair: '#3B3B4F', style: 'short', acc: 'none',   top: '#6B7280' }
};

SS.svgAvatarSrc = function (pid) {
  var c = SS.AVATAR_CFG[pid] || SS.AVATAR_CFG.guest;
  var s = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100">' +
    '<defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="' + c.bg[0] + '"/><stop offset="1" stop-color="' + c.bg[1] + '"/></linearGradient></defs>' +
    '<rect width="100" height="100" fill="url(#g)"/>' +
    '<path d="M12 100c2-24 18-32 38-32s36 8 38 32z" fill="' + c.top + '"/>' +
    '<rect x="42" y="56" width="16" height="16" rx="6" fill="' + c.skin + '"/>' +
    '<ellipse cx="50" cy="42" rx="21" ry="23" fill="' + c.skin + '"/>';
  if (c.style === 'wave') {
    s += '<path d="M27 46c-4-22 8-33 23-33s27 11 23 33c-1-10-5-17-8-19-6 5-26 5-30 0-3 2-7 9-8 19z" fill="' + c.hair + '"/>';
  } else if (c.style === 'bun') {
    s += '<circle cx="50" cy="15" r="8" fill="' + c.hair + '"/><path d="M29 42c0-17 9-24 21-24s21 7 21 24c-5-8-12-12-21-12s-16 4-21 12z" fill="' + c.hair + '"/>';
  } else {
    s += '<path d="M29 40c0-17 9-23 21-23s21 6 21 23c-5-8-12-11-21-11s-16 3-21 11z" fill="' + c.hair + '"/>';
  }
  if (c.acc === 'shades') {
    s += '<rect x="32" y="37" width="36" height="11" rx="5" fill="#0B0B0F"/><path d="M34 40h12" stroke="#B8EA7C" stroke-width="1.6" stroke-linecap="round"/>';
  } else {
    s += '<circle cx="42" cy="43" r="2.4" fill="#1B1030"/><circle cx="58" cy="43" r="2.4" fill="#1B1030"/>';
  }
  s += '<path d="M42 52q8 7 16 0" stroke="#1B1030" stroke-width="2.4" fill="none" stroke-linecap="round"/>';
  if (c.acc === 'phones') {
    s += '<path d="M27 44a23 23 0 0 1 46 0" stroke="#B8EA7C" stroke-width="4" fill="none" stroke-linecap="round"/>' +
      '<rect x="22" y="40" width="8" height="14" rx="4" fill="#B8EA7C"/><rect x="70" y="40" width="8" height="14" rx="4" fill="#B8EA7C"/>';
  }
  if (c.acc === 'cap') {
    s += '<path d="M27 34c2-12 12-18 23-18s21 6 23 18z" fill="#0B0B0F"/><path d="M27 34h34" stroke="#0B0B0F" stroke-width="5" stroke-linecap="round"/>' +
      '<circle cx="50" cy="22" r="2" fill="#B8EA7C"/>';
  }
  s += '</svg>';
  return 'data:image/svg+xml;utf8,' + encodeURIComponent(s);
};

SS.avatarSrc = function (pid) {
  if (SS.assets[pid]) return SS.assets[pid];
  if (pid === 'arjun') return SS.ARJUN_URL;
  return SS.svgAvatarSrc(pid);
};
