// Impression ESC/POS via WebUSB. Cible : tablette Android + imprimante
// thermique 80mm (voir preparation-finale-pos.md section 4). Non
// verifiable contre un vrai peripherique dans cet environnement de dev --
// ecrit defensivement (feature-detection, jamais d'exception qui remonte
// a l'appelant) pour ne jamais bloquer la vente si l'impression echoue.

export function isPrinterSupported(): boolean {
  return typeof navigator !== "undefined" && "usb" in navigator;
}

/**
 * A appeler depuis un geste utilisateur explicite (clic sur "Associer une
 * imprimante") : WebUSB exige un geste pour navigator.usb.requestDevice(),
 * impossible de le declencher silencieusement en arriere-plan.
 */
export async function requestPrinterPairing(): Promise<boolean> {
  if (!isPrinterSupported()) return false;

  try {
    await navigator.usb.requestDevice({ filters: [] });
    return true;
  } catch {
    // L'utilisateur a annule la selection, ou aucun peripherique disponible.
    return false;
  }
}

/**
 * Envoie les octets a la premiere imprimante deja autorisee (getDevices()
 * ne redemande pas de permission). Best-effort : n'importe quel echec est
 * avale, l'impression ne doit jamais faire echouer la vente elle-meme.
 */
export async function printReceipt(bytes: Uint8Array): Promise<boolean> {
  if (!isPrinterSupported()) return false;

  try {
    const devices = await navigator.usb.getDevices();
    const printer = devices[0];
    if (!printer) return false;

    await printer.open();
    if (printer.configuration === null) {
      await printer.selectConfiguration(1);
    }

    const usbInterface = printer.configuration?.interfaces[0];
    if (!usbInterface) return false;

    await printer.claimInterface(usbInterface.interfaceNumber);

    const outEndpoint = usbInterface.alternate.endpoints.find((e) => e.direction === "out");
    if (!outEndpoint) return false;

    await printer.transferOut(outEndpoint.endpointNumber, bytes);
    await printer.close();

    return true;
  } catch {
    return false;
  }
}
