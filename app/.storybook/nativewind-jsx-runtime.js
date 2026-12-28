// Lightweight ESM-safe NativeWind JSX runtime bridge for Storybook Web (Vite + react-native-web).
// Turns `className` props on react-native-web primitives into `{ $$css: true, [className]: className }`
// so Tailwind CSS classes from `global.css` apply identically on Web Storybook and Native Metro.
import React from "react";
import * as ReactJSXRuntime from "react/jsx-runtime";

function attachCss(props) {
  if (!props || typeof props !== "object") return props;
  const hasClass = typeof props.className === "string" && props.className.length > 0;
  const hasContentClass =
    typeof props.contentContainerClassName === "string" &&
    props.contentContainerClassName.length > 0;

  if (!hasClass && !hasContentClass) return props;

  const next = { ...props };

  if (hasClass) {
    const cssObj = { $$css: true, [props.className]: props.className };
    next.style = Array.isArray(props.style)
      ? [cssObj, ...props.style]
      : props.style
        ? [cssObj, props.style]
        : cssObj;
    delete next.className;
  }

  if (hasContentClass) {
    const cssObj = {
      $$css: true,
      [props.contentContainerClassName]: props.contentContainerClassName
    };
    next.contentContainerStyle = Array.isArray(props.contentContainerStyle)
      ? [cssObj, ...props.contentContainerStyle]
      : props.contentContainerStyle
        ? [cssObj, props.contentContainerStyle]
        : cssObj;
    delete next.contentContainerClassName;
  }

  return next;
}

function shouldBridgeType(type) {
  // Only bridge React Native components (functions/forwardRefs); keep native HTML tags untouched
  // so regular DOM elements (`<div>`, `<svg>`, `<button>`) receive plain `className`.
  return typeof type !== "string";
}

function isDomTag(type) {
  return typeof type === "string";
}

function maybeTransform(type, props) {
  if (!props || isDomTag(type)) return props;
  if (props.className === undefined && props.contentContainerClassName === undefined) return props;
  if (shouldBridgeType(type)) {
    // Only apply $$css transform to react-native-web primitives (forwardRef / component classes)
    // Wait: user function components might accept `className` as a prop — pass through for plain functions
    // unless it's a forwardRef/class or has RN displayName!
    const isForwardRef = typeof type === "object" && type !== null && type.$$typeof === Symbol.for("react.forward_ref");
    const isClass = typeof type === "function" && type.prototype && type.prototype.isReactComponent;
    const displayName = type?.displayName || type?.render?.displayName || "";
    const isRnPrimitive =
      isForwardRef ||
      isClass ||
      /^(View|Text|Pressable|ScrollView|TextInput|Image|Touchable|SafeArea)/.test(displayName);
    if (isRnPrimitive) {
      return attachCss(props);
    }
  }
  return props;
}

export const Fragment = React.Fragment;

export function jsx(type, props, key) {
  return ReactJSXRuntime.jsx(type, maybeTransform(type, props), key);
}

export function jsxs(type, props, key) {
  return ReactJSXRuntime.jsxs(type, maybeTransform(type, props), key);
}

export function createElement(type, props, ...children) {
  return React.createElement(type, maybeTransform(type, props), ...children);
}
