"use client";
import { Component, useState, type ReactNode } from "react";
import FlatScene from "./FlatScene";
import Scene from "./Scene";

const hasWebGL = () => { try { return Boolean(document.createElement("canvas").getContext("webgl2")); } catch { return false; } };

class Guard extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() { return { failed: true }; }
  render() { return this.state.failed ? <FlatScene /> : this.props.children; }
}
/** 3D where the browser can, 2D where it can't. The page never goes blank. */
export default function World() {
  const [ok] = useState(hasWebGL);
  return ok ? <Guard><Scene /></Guard> : <FlatScene />;
}
