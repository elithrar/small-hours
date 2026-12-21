import { useEffect, useEffectEvent } from "react";

// The server sends no log data over the socket. A fresh snapshot also closes
// the gap between the last read and a new connection (e.g. after iOS sleeps).
export function useLive(slug: string, active: boolean, refresh: () => void) {
  const read = useEffectEvent(refresh);
  useEffect(() => {
    if (!active) return;
    let socket: WebSocket | undefined;
    let timer: number | undefined;
    let delay = 1_000;
    function close() {
      clearTimeout(timer);
      if (socket) {
        socket.onclose = null;
        socket.close();
        socket = undefined;
      }
    }
    function connect() {
      if (document.hidden || !navigator.onLine || socket) return;
      const url = new URL("/api/h/" + slug + "/live", location.href);
      url.protocol = location.protocol === "https:" ? "wss:" : "ws:";
      socket = new WebSocket(url);
      socket.onopen = () => {
        delay = 1_000;
        read();
      };
      socket.onmessage = (e) => {
        if (e.data === "refresh") read();
      };
      socket.onclose = () => {
        socket = undefined;
        if (!document.hidden && navigator.onLine) {
          timer = window.setTimeout(() => {
            read();
            connect();
          }, delay);
          delay = Math.min(delay * 2, 30_000);
        }
      };
    }
    function resume() {
      close();
      if (!document.hidden && navigator.onLine) {
        read();
        connect();
      }
    }

    connect();
    document.addEventListener("visibilitychange", resume);
    window.addEventListener("pageshow", resume);
    window.addEventListener("pagehide", close);
    window.addEventListener("offline", close);
    window.addEventListener("online", resume);
    return () => {
      close();
      document.removeEventListener("visibilitychange", resume);
      window.removeEventListener("pageshow", resume);
      window.removeEventListener("pagehide", close);
      window.removeEventListener("offline", close);
      window.removeEventListener("online", resume);
    };
  }, [active, slug]);
}
