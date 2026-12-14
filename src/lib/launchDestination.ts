// Call only after Auth restoration, account callbacks and pending signup.
// Keep classic mode, recovery URLs, and a failed Auth read on the old path.
export function launchDestination(location: {pathname:string; search:string; hash:string}, options:{
  loadError:boolean; opening:boolean; playIntro:()=>boolean;
}):'/intro'|'/home'|null {
  if (location.pathname!=='/' || location.search || location.hash || options.loadError) return null;
  return options.opening && options.playIntro() ? '/intro' : '/home';
}
