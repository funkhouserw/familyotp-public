import React from "react";
import * as ReactJSXDevRuntime from "react/jsx-dev-runtime";
import { jsx, jsxs, Fragment } from "./nativewind-jsx-runtime.js";

function maybeTransformDev(type, props) {
  if (!props || typeof type === "string") return props;
  if (props.className === undefined && props.contentContainerClassName === undefined) return props;

  const isForwardRef =
    typeof type === "object" && type !== null && type.$$typeof === Symbol.for("react.forward_ref");
  const isClass = typeof type === "function" && type.prototype && type.prototype.isReactComponent;
  const displayName = type?.displayName || type?.render?.displayName || "";
  const isRnPrimitive =
    isForwardRef ||
    isClass ||
    /^(View|Text|Pressable|ScrollView|TextInput|Image|Touchable|SafeArea)/.test(displayName);

  if (!isRnPrimitive) return props;

  const next = { ...props };
  if (typeof props.className === "string" && props.className.length > 0) {
    const cssObj = { $$css: true, [props.className]: props.className };
    next.style = Array.isArray(props.style)
      ? [cssObj, ...props.style]
      : props.style
        ? [cssObj, props.style]
        : cssObj;
    delete next.className;
  }
  if (
    typeof props.contentContainerClassName === "string" &&
    props.contentContainerClassName.length > 0
  ) {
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

export { Fragment, jsx, jsxs };

export function jsxDEV(type, props, key, isStaticChildren, source, self) {
  return ReactJSXDevRuntime.jsxDEV(
    type,
    maybeTransformDev(type, props),
    key,
    isStaticChildren,
    source,
    self
  );
}
