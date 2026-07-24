import { describe, expect, test, afterEach } from "vitest";
import { isPrinterSupported, printReceipt, requestPrinterPairing } from "./printer";

describe("printer (no WebUSB in this test environment)", () => {
  afterEach(() => {
    // @ts-expect-error nettoyage d'un mock ajoute dans un test
    delete globalThis.navigator?.usb;
  });

  test("isPrinterSupported returns false when navigator.usb is absent", () => {
    expect(isPrinterSupported()).toBe(false);
  });

  test("printReceipt never throws and resolves false when unsupported", async () => {
    await expect(printReceipt(new Uint8Array([1, 2, 3]))).resolves.toBe(false);
  });

  test("requestPrinterPairing never throws and resolves false when unsupported", async () => {
    await expect(requestPrinterPairing()).resolves.toBe(false);
  });

  test("printReceipt never throws even if the USB transfer itself fails", async () => {
    // @ts-expect-error injection minimale pour simuler un peripherique defaillant
    globalThis.navigator.usb = {
      getDevices: async () => [
        {
          open: async () => {
            throw new Error("device unplugged");
          },
        },
      ],
    };

    await expect(printReceipt(new Uint8Array([1, 2, 3]))).resolves.toBe(false);
  });
});
