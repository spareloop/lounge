// Finding a performer photo with the separate Performer Image Search plugin.
// That plugin adds its "Search Images" button to any `.detail-header-buttons`
// element on a /performers/<id> page and reads the name from `.performer-name`,
// so Lounge's profile offers both and the plugin takes it from there.
export const PHOTO_PARAM = 'photo';
const BUTTON_ID = 'pis-search-button';

// The plugin defines this global when it's installed and enabled.
export const hasPhotoSearch = () => typeof (window as any).pisHideModal === 'function';

// Opens the plugin's search for the profile on screen (its button appears shortly after the page).
export function openPhotoSearch(waitMs = 6000) {
  const start = Date.now();
  const tryClick = () => {
    const b = document.getElementById(BUTTON_ID);
    if (b) b.click();
    else if (Date.now() - start < waitMs) setTimeout(tryClick, 200);
  };
  tryClick();
}

// A profile opened with ?photo=1 goes straight to the search (and drops the flag).
export function takePhotoFlag(): boolean {
  const url = new URL(window.location.href);
  if (url.searchParams.get(PHOTO_PARAM) !== '1') return false;
  url.searchParams.delete(PHOTO_PARAM);
  window.history.replaceState(window.history.state, '', url);
  return true;
}
