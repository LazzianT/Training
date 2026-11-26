/*
  KKP demo mode. The company runs both flows: participants may answer over QR,
  and HR may type in paper sheets (HR's entry wins). The KKP report covers the
  paper flow only, so with VITE_KKP_MODE=true the participant-facing paths (QR,
  trainer's "Acara Saya", self-printed certificates) are hidden from the menus.
  The routes and the server stay as they are.
*/
export const KKP_MODE = import.meta.env.VITE_KKP_MODE === 'true';
