"use client";

import { useEffect } from "react";

/** Bring the first visible field error into view after a submission. */
export function FormErrorFocus() {
  useEffect(() => {
    let observer: MutationObserver | null = null;
    let timer: number | undefined;
    let expiry: number | undefined;

    function stop() {
      observer?.disconnect();
      observer = null;
      if (timer !== undefined) window.clearTimeout(timer);
      if (expiry !== undefined) window.clearTimeout(expiry);
      timer = undefined;
      expiry = undefined;
    }

    function watch(root: HTMLElement, includeNativeInvalid = false) {
      stop();
      const focusFirstError = () => {
        if (!root.isConnected) { stop(); return; }
        const selector = '[aria-invalid="true"]:not([disabled]), [data-field-error="true"], [data-form-error="true"]' + (includeNativeInvalid ? ', input:invalid:not([disabled]), select:invalid:not([disabled]), textarea:invalid:not([disabled])' : '');
        const candidates = Array.from(root.querySelectorAll<HTMLElement>(selector));
        const visible = (element: HTMLElement) => element.getClientRects().length > 0 && !element.closest('[hidden], [inert], [aria-hidden="true"]');
        const field = candidates.filter(visible).map((element) => {
          if (element.hasAttribute("data-field-error")) {
            return Array.from(element.querySelectorAll<HTMLElement>('input:not([disabled]), select:not([disabled]), textarea:not([disabled]), button:not([disabled]), [tabindex]:not([tabindex="-1"])')).find(visible) ?? element;
          }
          return element;
        })[0] ?? Array.from(root.querySelectorAll<HTMLElement>('[role="alert"]')).find(visible);
        if (!field) return;
        stop();
        if ((field.hasAttribute("data-field-error") || field.getAttribute("role") === "alert") && !field.hasAttribute("tabindex")) field.tabIndex = -1;
        field.focus({ preventScroll: true });
        field.scrollIntoView({ behavior: "smooth", block: "center" });
      };
      const schedule = () => {
        if (timer !== undefined) window.clearTimeout(timer);
        timer = window.setTimeout(focusFirstError, 0);
      };
      observer = new MutationObserver(schedule);
      observer.observe(root, { subtree: true, childList: true, attributes: true, attributeFilter: ["aria-invalid", "data-field-error", "data-form-error", "disabled"] });
      expiry = window.setTimeout(stop, 30000);
      schedule();
    }

    function onSubmit(event: SubmitEvent) {
      if (event.target instanceof HTMLFormElement) watch(event.target);
    }

    function onClick(event: MouseEvent) {
      const button = event.target instanceof Element ? event.target.closest("button") : null;
      if (!(button instanceof HTMLButtonElement) || button.disabled || button.type === "submit") return;
      const dialog = button.closest('[role="dialog"]');
      const footerAction = Boolean(dialog && button.closest("footer") && !["btn-secondary", "btn-ghost", "btn-danger", "btn-soft"].some((name) => button.classList.contains(name)));
      if (!button.classList.contains("btn-primary") && !footerAction) return;
      const form = button.form ?? dialog?.querySelector("form");
      if (form instanceof HTMLFormElement) watch(form);
      else if (dialog instanceof HTMLElement) watch(dialog);
    }

    function onInvalid(event: Event) {
      const field = event.target;
      if (!(field instanceof HTMLElement)) return;
      const root = field.closest("form") ?? field.closest('[role="dialog"]');
      if (root instanceof HTMLElement) watch(root, true);
    }

    document.addEventListener("submit", onSubmit, true);
    document.addEventListener("click", onClick, true);
    document.addEventListener("invalid", onInvalid, true);
    return () => {
      document.removeEventListener("submit", onSubmit, true);
      document.removeEventListener("click", onClick, true);
      document.removeEventListener("invalid", onInvalid, true);
      stop();
    };
  }, []);

  return null;
}
