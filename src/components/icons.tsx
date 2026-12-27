const paths = {
  tournaments: 'M4 5h16v12H4zM12 3v16M4 11h16',
  players: 'M9 11a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7ZM2.5 20c.5-3.6 3-5.5 6.5-5.5s6 1.900 6.500 5.500M16 4.500a3.500 3.500 0 0 1 0 6.200M18 14.900c2 .8 3.200 2.500 3.500 5.100',
  add: 'M12 5v14M5 12h14',
  account: 'M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8ZM4.500 20.500c.7-4 3.500-6 7.500-6s6.800 2 7.500 6',
};
export const Icon = ({ name }: { name: keyof typeof paths }) => (
  <svg aria-hidden="true" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d={paths[name]} /></svg>);
