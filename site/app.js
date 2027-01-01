(() => {
  // 1. Rotating channel headline (2-line zero-shift vertical reel)
  const reelEl = document.getElementById("channelReel");
  const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  if (reelEl && !reduceMotion) {
    const items = Array.from(reelEl.querySelectorAll(".channel-item"));
    let channelIdx = 0;

    if (items.length > 1) {
      setInterval(() => {
        if (document.hidden) return;
        const current = items[channelIdx];
        channelIdx = (channelIdx + 1) % items.length;
        const next = items[channelIdx];

        // Ensure next starts cleanly below before animating in
        next.classList.remove("is-leaving", "is-active");
        void next.offsetWidth;

        current.classList.remove("is-active");
        current.classList.add("is-leaving");
        next.classList.add("is-active");

        setTimeout(() => {
          current.classList.remove("is-leaving");
        }, 500);
      }, 2600);
    }
  }

  // 2. Hero demo video controls
  const heroVideo = document.getElementById("heroVideo");
  const videoToggle = document.getElementById("heroVideoToggle");
  const videoReplay = document.getElementById("heroVideoReplay");

  if (heroVideo && videoToggle) {
    const labelEl = videoToggle.querySelector(".ctrl-label");
    const syncToggleUI = (isPaused) => {
      videoToggle.setAttribute("aria-pressed", String(isPaused));
      videoToggle.setAttribute("aria-label", isPaused ? "Play demo video" : "Pause demo video");
      if (labelEl) labelEl.textContent = isPaused ? "Play" : "Pause";
    };

    if (reduceMotion) {
      heroVideo.pause();
      heroVideo.removeAttribute("autoplay");
      syncToggleUI(true);
    }

    videoToggle.addEventListener("click", () => {
      if (heroVideo.paused) {
        heroVideo.play().catch(() => {});
        syncToggleUI(false);
      } else {
        heroVideo.pause();
        syncToggleUI(true);
      }
    });

    if (videoReplay) {
      videoReplay.addEventListener("click", () => {
        heroVideo.currentTime = 0;
        heroVideo.play().catch(() => {});
        syncToggleUI(false);
      });
    }

    heroVideo.addEventListener("play", () => syncToggleUI(false));
    heroVideo.addEventListener("pause", () => syncToggleUI(true));
  }

  // 3. Real iPhone screenshot switcher
  const imgEl = document.getElementById("appScreenshot");
  const captionEl = document.getElementById("shotCaption");
  const panelEl = document.getElementById("shot-panel");
  const tabs = Array.from(document.querySelectorAll(".shot-tab"));

  const shots = {
    mycodes: {
      src: "./screenshots/screen-mycodes.png",
      alt: "Real iPhone screenshot of My codes showing live outgoing codes for My Family (128 332), Ben (040 416), Maya's shapes, and Teddy's words (piano, coral).",
      caption: "Your live outgoing codes—every person gets their own unique code so nobody else can reuse it."
    },
    home: {
      src: "./screenshots/screen-home.png",
      alt: "Real iPhone screenshot of Family OTP Who's calling? screen with pinned contacts, groups, and Face ID-locked Show all codes.",
      caption: "Who’s calling? screen with pinned family members, groups, and Face ID–locked Show all codes."
    },
    words: {
      src: "./screenshots/screen-teddy.png",
      alt: "Real iPhone screenshot of Teddy's contact page showing two everyday words (derby, zest) on a 5-minute timer.",
      caption: "2 easy words (derby, zest) on a 5-minute timer—easy for older parents to read aloud without rushing."
    },
    shapes: {
      src: "./screenshots/screen-maya.png",
      alt: "Real iPhone screenshot of Maya's contact page showing three patterned colors and shapes (Green Circle, Blue Square, Blue Triangle) on a 2-minute timer.",
      caption: "Large patterned colors and shapes for young kids who can’t read yet or color-blind family members."
    },
    group: {
      src: "./screenshots/screen-group.png",
      alt: "Real iPhone screenshot of the My Family shared group page showing code 128 332, Copy with time, and Check an older code.",
      caption: "Shared group code (128 332) with Copy with time and Check an older code for family chats."
    },
    child: {
      src: "./screenshots/screen-child.png",
      alt: "Real iPhone screenshot of Family OTP Limited access mode showing large round contact buttons and a locked Settings icon.",
      caption: "Big photo buttons and PIN-locked settings for kids, older relatives, or simplified phones."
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

  // 4. Mobile navigation toggle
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
