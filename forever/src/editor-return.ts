// Editor documents can change during playback and planning. The original
// library tab remains the sole owner of its in-memory OAuth session.
export function returnToLibrary(editor:Pick<Window,"opener"|"location"|"close">){
  try{
    const library:Window|null=editor.opener;
    if(!library||library.closed||library.location.origin!==editor.location.origin||
       !library.document.querySelector("dialog #lookup"))return false;
    library.focus();
    editor.close();
    return true;
  }catch{
    // A closed or navigated opener cannot be trusted. Follow the local link.
    return false;
  }
}
