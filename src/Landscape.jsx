import React, { memo } from "react";

// A fixed seed keeps the ridgelines and trees stable across renders.
function Landscape() {
  let seed = 183;
  function random() {
    seed = (seed * 16807) % 2147483647;
    return seed / 2147483647;
  }
  const layers = [
    "#c77152",
    "#ad5944",
    "#844239",
    "#5c3030",
    "#3b2427",
    "#231c21",
  ];
  return (
    <svg
      className="scene"
      viewBox="0 0 1000 210"
      preserveAspectRatio="xMaxYMid slice"
      aria-hidden="true"
    >
      <defs>
        <radialGradient id="sky" cx="75%" cy="55%" r="67%">
          <stop stopColor="#ffbc78" />
          <stop offset=".35" stopColor="#df7954" />
          <stop offset=".72" stopColor="#83443c" />
          <stop offset="1" stopColor="#342329" />
        </radialGradient>
        <linearGradient id="shade">
          <stop stopColor="#201b20" />
          <stop offset=".24" stopColor="#211b20" stopOpacity=".9" />
          <stop offset=".69" stopColor="#211b20" stopOpacity="0" />
        </linearGradient>
        <path
          id="pine"
          d="M0 0l-3 10 2-1-5 9 3-1-5 10 6-2v5h4v-5l6 2-5-10 3 1-5-9 2 1Z"
        />
      </defs>
      <path fill="url(#sky)" d="M0 0h1000v210H0z" />
      <circle cx="755" cy="89" r="49" fill="#ffdc98" />
      {Array.from({ length: 22 }, (_, i) => (
        <ellipse
          key={i}
          cx={420 + random() * 600}
          cy={random() * 95}
          rx={random() * 70}
          ry={random() * 1.3}
          fill="#ffdc9e"
          opacity=".18"
        />
      ))}
      {layers.map((color, i) => {
        const points = Array.from({ length: 201 }, (_, j) => {
          const x = j * 5;
          const y =
            83 +
            i * 20 +
            Math.sin(j * 0.082 + i * 3) * 17 +
            Math.sin(j * 0.21 + i) * 5 +
            random() * 5 -
            Math.max(0, x - 830) * (0.16 + i * 0.08) +
            Math.max(0, 95 - Math.abs(x - 750)) * 0.19;
          return [x, y];
        });
        return (
          <g key={color} fill={color}>
            <polygon points={"0,220 " + points.join(" ") + " 1000,220"} />
            {i >= 3 &&
              points.map(([x, y], j) => {
                const s =
                  (0.08 + random() * 0.15) *
                  (i - 2) *
                  (1 + Math.max(0, x - 880) / 60);
                return (
                  <use
                    key={j}
                    href="#pine"
                    transform={
                      "translate(" +
                      x +
                      " " +
                      (y - s * 25) +
                      ") scale(" +
                      s +
                      ")"
                    }
                  />
                );
              })}
          </g>
        );
      })}
      <path
        fill="none"
        stroke="#542e2a"
        strokeWidth="1.6"
        d="M614 47q6 0 9 4 2-6 8-7m-43 17q5 0 7 3 2-5 7-5m48-28q4 0 6 3 2-4 6-4"
      />
      <path fill="url(#shade)" d="M0 0h1000v210H0z" />
    </svg>
  );
}
export default memo(Landscape);
