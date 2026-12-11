import type { BrowserCamera } from '../../application/camera-device-match';

export type { BrowserCamera } from '../../application/camera-device-match';

/** Cameras the browser lists. Never asks for permission, so labels are empty until the page has it. */
export async function listBrowserCameras(): Promise<BrowserCamera[]> {
  if (typeof navigator === 'undefined' || !navigator.mediaDevices?.enumerateDevices) {
    return [];
  }
  try {
    const listed = await navigator.mediaDevices.enumerateDevices();
    return listed
      .filter((device) => device.kind === 'videoinput' && device.deviceId)
      .map((device) => ({ deviceId: device.deviceId, label: device.label }));
  } catch {
    return [];
  }
}

/** Asks for camera access once and closes the camera straight away. True when the browser allowed it. */
export async function requestBrowserCameraAccess(): Promise<boolean> {
  if (typeof navigator === 'undefined' || !navigator.mediaDevices?.getUserMedia) {
    return false;
  }
  try {
    const stream = await navigator.mediaDevices.getUserMedia({ video: true, audio: false });
    for (const track of stream.getTracks()) {
      track.stop();
    }
    return true;
  } catch {
    return false;
  }
}
