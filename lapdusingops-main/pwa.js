(() => {
  const currentScript = document.currentScript;
  const scriptUrl = new URL(currentScript?.src || "pwa.js", location.href);
  const appBase = new URL("./", scriptUrl);
  const manifestLink = document.querySelector('link[rel="manifest"]');
  if (manifestLink) manifestLink.href = new URL("manifest.webmanifest", appBase).href;

  document.querySelectorAll("#app-switcher, #dukops-panel, .app-switch-tab, [data-app-tab='dukops']")
    .forEach((el) => el.remove());
  document.body.classList.remove("dukops-mode");
  document.querySelectorAll("style").forEach((style) => {
    if (style.textContent.includes("#app-switcher") || style.textContent.includes("#dukops-panel")) {
      style.remove();
    }
  });

  // Bersihkan semua tombol/elemen panel yang tidak dipakai agar tidak ada kotak putih kosong
  document.querySelectorAll(
    "#upload-lampiran-button, #upload-attachments-button, #pwa-install-button, #pwa-update-button, .pwa-control, #attachment-upload-dialog"
  ).forEach((el) => el.remove());

  // Hapus .date-controls jika tidak memiliki isi tampak (hanya span tersembunyi)
  const controls = document.querySelector(".date-controls");
  if (controls) {
    const visibleChildren = Array.from(controls.children).filter((el) => {
      const style = getComputedStyle(el);
      return !el.hidden && style.display !== "none" && el.textContent.trim() !== "";
    });
    if (!visibleChildren.length) controls.remove();
  }

  if (!("serviceWorker" in navigator)) return;

  let reloading = false;
  window.addEventListener("beforeinstallprompt", (event) => {
    event.preventDefault();
  });

  navigator.serviceWorker.addEventListener("controllerchange", () => {
    if (reloading) return;
    reloading = true;
    location.reload();
  });

  navigator.serviceWorker.register(new URL("service-worker.js", appBase).href, { scope: appBase.pathname })
    .then((serviceWorkerRegistration) => {
      serviceWorkerRegistration.update().catch(() => {});
    })
    .catch((error) => console.warn("PWA service worker tidak dapat didaftarkan:", error));
})();