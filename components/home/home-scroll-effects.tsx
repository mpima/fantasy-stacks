"use client";

import { useEffect } from "react";

const ROOT_CLASS = "home-scrollytelling";
const SLIDE_SELECTOR = "[data-story-slide]";
const JUMP_SELECTOR = "[data-story-jump]";

function shouldIgnoreStoryHotkeys(target: EventTarget | null) {
  if (!(target instanceof HTMLElement)) {
    return false;
  }

  if (target.isContentEditable || target.closest("[data-no-story-hotkeys='true']")) {
    return true;
  }

  const tag = target.tagName.toLowerCase();
  if (tag === "input" || tag === "textarea" || tag === "select" || tag === "button" || tag === "summary") {
    return true;
  }

  if (tag === "a" && target.hasAttribute("href")) {
    return true;
  }

  const role = target.getAttribute("role");
  return role === "button" || role === "link";
}

export function HomeScrollEffects() {
  useEffect(() => {
    const html = document.documentElement;
    const body = document.body;
    const slides = Array.from(document.querySelectorAll<HTMLElement>(SLIDE_SELECTOR));
    const jumpButtons = Array.from(document.querySelectorAll<HTMLButtonElement>(JUMP_SELECTOR));

    if (!slides.length) {
      return;
    }

    let raf = 0;
    let activeIndex = -1;

    const setActive = (nextIndex: number) => {
      const clamped = Math.max(0, Math.min(nextIndex, slides.length - 1));
      if (clamped === activeIndex) {
        return;
      }

      activeIndex = clamped;
      html.style.setProperty("--home-active-index", String(activeIndex));

      slides.forEach((slide, index) => {
        slide.classList.toggle("is-active", index === activeIndex);
        slide.classList.toggle("is-before", index < activeIndex);
        slide.classList.toggle("is-after", index > activeIndex);
      });

      jumpButtons.forEach((button, index) => {
        const isActive = index === activeIndex;
        button.classList.toggle("is-active", isActive);
        button.setAttribute("aria-current", isActive ? "true" : "false");
      });
    };

    const scrollToIndex = (nextIndex: number) => {
      const clamped = Math.max(0, Math.min(nextIndex, slides.length - 1));
      slides[clamped]?.scrollIntoView({ behavior: "smooth", block: "start" });
    };

    const update = () => {
      raf = 0;
      const maxScroll = Math.max(html.scrollHeight - window.innerHeight, 1);
      const progress = Math.min(Math.max(window.scrollY / maxScroll, 0), 1);
      html.style.setProperty("--home-scroll-progress", progress.toFixed(4));
      html.style.setProperty("--home-scroll-y", window.scrollY.toFixed(1));

      const viewportCenter = window.innerHeight * 0.5;
      let nearestIndex = 0;
      let nearestDistance = Number.POSITIVE_INFINITY;

      slides.forEach((slide, index) => {
        const rect = slide.getBoundingClientRect();
        const center = rect.top + rect.height / 2;
        const distance = Math.abs(center - viewportCenter);
        if (distance < nearestDistance) {
          nearestDistance = distance;
          nearestIndex = index;
        }
      });

      setActive(nearestIndex);
    };

    const scheduleUpdate = () => {
      if (raf) return;
      raf = window.requestAnimationFrame(update);
    };

    const onKeyDown = (event: KeyboardEvent) => {
      if (shouldIgnoreStoryHotkeys(event.target)) {
        return;
      }

      if (event.key === "ArrowDown" || event.key === "PageDown" || event.key === " ") {
        event.preventDefault();
        scrollToIndex(activeIndex + 1);
      }

      if (event.key === "ArrowUp" || event.key === "PageUp") {
        event.preventDefault();
        scrollToIndex(activeIndex - 1);
      }
    };

    const jumpHandlers = new Map<HTMLButtonElement, EventListener>();
    jumpButtons.forEach((button, index) => {
      const handler: EventListener = (event) => {
        event.preventDefault();
        scrollToIndex(index);
      };
      jumpHandlers.set(button, handler);
      button.addEventListener("click", handler);
    });

    html.classList.add(ROOT_CLASS);
    body.classList.add(ROOT_CLASS);
    setActive(0);
    update();

    window.addEventListener("scroll", scheduleUpdate, { passive: true });
    window.addEventListener("resize", scheduleUpdate);
    window.addEventListener("keydown", onKeyDown);

    return () => {
      html.classList.remove(ROOT_CLASS);
      body.classList.remove(ROOT_CLASS);
      html.style.removeProperty("--home-scroll-progress");
      html.style.removeProperty("--home-scroll-y");
      html.style.removeProperty("--home-active-index");
      if (raf) {
        window.cancelAnimationFrame(raf);
      }
      window.removeEventListener("scroll", scheduleUpdate);
      window.removeEventListener("resize", scheduleUpdate);
      window.removeEventListener("keydown", onKeyDown);
      jumpHandlers.forEach((handler, button) => button.removeEventListener("click", handler));
    };
  }, []);

  return null;
}
