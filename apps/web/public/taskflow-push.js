/* global self */
self.addEventListener("push", (event) => {
  event.waitUntil(
    self.registration.showNotification("TaskFlow", {
      body: "You have a new reminder.",
      tag: event.data?.json().tag,
      icon: "/icon.svg",
    }),
  );
});
self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  event.waitUntil(self.clients.openWindow("/inbox"));
});
