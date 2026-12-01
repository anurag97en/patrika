// Minimal stroke icon set (24px grid).
const P = {
  search: 'M11 4a7 7 0 1 0 0 14 7 7 0 0 0 0-14zm9 16-4.3-4.3',
  paper: 'M6 3h9l4 4v14H6zM14 3v5h5M9 12h7M9 16h7',
  bookmark: 'M6 3h12v18l-6-4-6 4z',
  filter: 'M4 5h16M7 12h10M10 19h4',
  chev: 'm6 9 6 6 6-6',
  home: 'M3 11 12 4l9 7M5 10v10h14V10',
  doc: 'M7 3h10v18H7zM10 8h4M10 12h4M10 16h2',
  list: 'M8 6h12M8 12h12M8 18h12M4 6h.01M4 12h.01M4 18h.01',
  users: 'M9 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8zm-6 10a6 6 0 0 1 12 0M17 11a3 3 0 1 0 0-6M21 21a5 5 0 0 0-4-5',
  layers: 'm12 3 9 5-9 5-9-5zM3 13l9 5 9-5',
  lines: 'M4 6h16M4 10h16M4 14h10M4 18h7',
  user: 'M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8zm-7 9a7 7 0 0 1 14 0',
  note: 'M5 4h14v16H5zM9 9h6M9 13h6M9 17h3',
  tag: 'M3 12V4h8l10 10-8 8zM7.5 7.5h.01',
  speaker: 'M4 10v4h4l5 4V6L8 10zM16 9a4 4 0 0 1 0 6',
  bulb: 'M9 18h6M10 21h4M12 3a6 6 0 0 0-4 10.5c.7.7 1 1.5 1 2.5h6c0-1 .3-1.8 1-2.5A6 6 0 0 0 12 3z',
  help: 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM9.5 9a2.5 2.5 0 1 1 3.5 2.3c-.6.3-1 .9-1 1.7M12 17h.01',
  bolt: 'M13 2 4 14h7l-1 8 9-12h-7z',
  cal: 'M4 6h16v15H4zM4 10h16M8 3v4M16 3v4',
  download: 'M12 3v12m-5-5 5 5 5-5M4 19h16',
  upload: 'M12 16V4m-5 5 5-5 5 5M4 20h16',
  target: 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM12 16a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM12 12h.01',
  scale: 'M12 3v18M7 21h10M5 7h14M5 7l-3 7a3 3 0 0 0 6 0zM19 7l-3 7a3 3 0 0 0 6 0z',
  chart: 'M5 20V11M11 20V5M17 20v-6M3 20h18',
  moon: 'M20 14.5A8 8 0 0 1 9.5 4a8 8 0 1 0 10.5 10.5z',
  sun: 'M12 17a5 5 0 1 0 0-10 5 5 0 0 0 0 10zM12 1v2M12 21v2M4.2 4.2l1.4 1.4M18.4 18.4l1.4 1.4M1 12h2M21 12h2M4.2 19.8l1.4-1.4M18.4 5.6l1.4-1.4',
  focus: 'M4 8V4h4M16 4h4v4M20 16v4h-4M8 20H4v-4',
  pen: 'M4 20h4L19 9l-4-4L4 16zM14 6l4 4',
  headphones: 'M4 15v-3a8 8 0 0 1 16 0v3M4 15h3v5H4zM17 15h3v5h-3z',
  share: 'M12 3v12M7 8l5-5 5 5M5 14v6h14v-6',
  link: 'M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1',
  find: 'M11 4a7 7 0 1 0 0 14 7 7 0 0 0 0-14zm9 16-4.3-4.3',
  left: 'm15 18-6-6 6-6', right: 'm9 18 6-6-6-6',
  panel: 'M4 4h16v16H4zM9 4v16',
  flame: 'M12 22c4 0 7-3 7-7 0-4-3-6-4-9-1 2-2 3-4 3 0-2 0-4-1-6-3 3-5 7-5 12 0 4 3 7 7 7z',
  check: 'M5 12l5 5 9-10', x: 'M6 6l12 12M18 6 6 18',
  plus: 'M12 5v14M5 12h14', trash: 'M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3',
  print: 'M7 9V3h10v6M7 17H4v-7h16v7h-3M7 14h10v7H7z',
  clock: 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM12 7v5l3 3',
  trophy: 'M8 21h8M12 17v4M7 4h10v5a5 5 0 0 1-10 0zM7 6H4a3 3 0 0 0 3 4M17 6h3a3 3 0 0 1-3 4',
  stop: 'M7 7h10v10H7z', play: 'M8 5v14l11-7z', pause: 'M8 5v14M16 5v14',
  eraser: 'M16 3l5 5-11 11H5l-2-2zM9 9l6 6', type: 'M5 6V4h14v2M12 4v16M9 20h6',
  save: 'M5 3h11l3 3v15H5zM8 3v5h7V3M8 14h8',
};
export function Icon({ name, size = 16 }) {
  if (name === 'telegram') return <svg width={size} height={size} viewBox="0 0 24 24"><circle cx="12" cy="12" r="11" fill="#29a9eb" /><path d="m6 12 11-4-2 10-4-3-2 2v-3l6-5-7 4z" fill="#fff" /></svg>;
  if (name === 'whatsapp') return <svg width={size} height={size} viewBox="0 0 24 24"><path d="M12 2a10 10 0 0 0-8.6 15L2 22l5.2-1.4A10 10 0 1 0 12 2z" fill="#25d366" /><path d="M9 7.5c.3 0 .6 0 .8.6l.8 1.8c.1.3 0 .5-.2.7l-.6.7c.6 1.2 1.6 2.2 2.9 2.9l.7-.7c.2-.2.4-.2.7-.1l1.8.9c.4.2.5.4.4.8-.3 1.2-1.4 1.8-2.4 1.6-3-.6-5.6-3.2-6.2-6.2-.2-1 .4-2.6 1.3-3z" fill="#fff" /></svg>;
  if (name === 'xlogo') return <svg width={size} height={size} viewBox="0 0 24 24"><path d="M4 4h4l4 5.5L16.5 4H20l-6.2 7.3L20.5 20h-4l-4.4-6-5 6H3.6l6.8-7.9z" fill="currentColor" /></svg>;
  return (
    <svg className="ic" width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d={P[name] || P.doc} />
    </svg>
  );
}
