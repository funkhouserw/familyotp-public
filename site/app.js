(() => {
  // 1. Rotating channel headline
  const channelEl = document.getElementById("rotatingChannel");
  const channels = ["call", "video call", "Zoom", "text"];
  const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  let channelIdx = 0;

  if (channelEl && !reduceMotion) {
    setInterval(() => {
      if (document.hidden) return;
      channelEl.classList.add("is-swapping");
      setTimeout(() => {
        channelIdx = (channelIdx + 1) % channels.length;
        channelEl.textContent = channels[channelIdx];
        channelEl.classList.remove("is-swapping");
      }, 190);
    }, 2600);
  }

  // 2. Real iPhone screenshot switcher
  const imgEl = document.getElementById("appScreenshot");
  const captionEl = document.getElementById("shotCaption");
  const panelEl = document.getElementById("shot-panel");
  const tabs = Array.from(document.querySelectorAll(".shot-tab"));

  const shots = {
    home: {
      src: "./screenshots/screen-home.png",
      alt: "Real iPhone screenshot of Family OTP Contacts screen showing live codes for Ben, Maya, Sarah, and the My Family shared group code.",
      caption: "Contacts screen with live codes unlocked for family members and a shared group code."
    },
    words: {
      src: "./screenshots/screen-teddy.png",
      alt: "Real iPhone screenshot of Teddy's contact page showing two easy-to-say words (slate, clear) on a 5-minute timer.",
      caption: "2 easy words on a 5-minute timer, easy for older parents to read aloud without rushing."
    },
    shapes: {
      src: "./screenshots/screen-maya.png",
      alt: "Real iPhone screenshot of Maya's contact page showing three patterned colors and shapes (Red Circle, Yellow Star, Green Star) on a 2-minute timer.",
      caption: "Large patterned colors and shapes for young kids or color-blind family members."
    },
    group: {
      src: "./screenshots/screen-group.png",
      alt: "Real iPhone screenshot of the My Family group page showing one shared 6-digit code, Copy with time, and 10-minute invite QR/link buttons.",
      caption: "One shared code everyone in a family chat can check in unison."
    },
    child: {
      src: "./screenshots/screen-child.png",
      alt: "Real iPhone screenshot of Family OTP Limited access mode showing large round contact buttons and a locked Settings icon.",
      caption: "Big buttons and PIN-locked settings for kids, older relatives, or simplified phones."
    }
  };

  function activateTab(tab, focusTab = false) {
    const key = tab.dataset.shot;
    const shot = shots[key];
    if (!shot) return;

    tabs.forEach((t) => {
      const on = t === tab;
      t.classList.toggle("active", on);
      t.setAttribute("aria-selected", String(on));
      t.setAttribute("tabindex", on ? "0" : "-1");
      if (on && panelEl) panelEl.setAttribute("aria-labelledby", t.id);
    });

    if (imgEl) {
      imgEl.src = shot.src;
      imgEl.alt = shot.alt;
    }
    if (captionEl) {
      captionEl.textContent = shot.caption;
    }
    if (focusTab) tab.focus();
  }

  tabs.forEach((tab, idx) => {
    tab.addEventListener("click", () => activateTab(tab));
    tab.addEventListener("keydown", (e) => {
      let nextIdx = -1;
      if (e.key === "ArrowRight") nextIdx = (idx + 1) % tabs.length;
      else if (e.key === "ArrowLeft") nextIdx = (idx - 1 + tabs.length) % tabs.length;
      else if (e.key === "Home") nextIdx = 0;
      else if (e.key === "End") nextIdx = tabs.length - 1;
      if (nextIdx >= 0) {
        e.preventDefault();
        activateTab(tabs[nextIdx], true);
      }
    });
  });

  // 3. Mobile navigation toggle
  const navToggle = document.getElementById("navToggle");
  const mobileNav = document.getElementById("mobileNav");

  if (navToggle && mobileNav) {
    const closeNav = (returnFocus = false) => {
      mobileNav.hidden = true;
      navToggle.setAttribute("aria-expanded", "false");
      if (returnFocus) navToggle.focus();
    };

    navToggle.addEventListener("click", () => {
      const isOpen = navToggle.getAttribute("aria-expanded") === "true";
      if (isOpen) {
        closeNav();
      } else {
        mobileNav.hidden = false;
        navToggle.setAttribute("aria-expanded", "true");
      }
    });

    mobileNav.querySelectorAll("a").forEach((link) => {
      link.addEventListener("click", () => closeNav());
    });

    document.addEventListener("keydown", (e) => {
      if (e.key === "Escape" && navToggle.getAttribute("aria-expanded") === "true") {
        closeNav(true);
      }
    });

    const desktopMq = window.matchMedia("(min-width: 721px)");
    const onResize = (e) => {
      if (e.matches) closeNav();
    };
    if (desktopMq.addEventListener) desktopMq.addEventListener("change", onResize);
  }
})();
