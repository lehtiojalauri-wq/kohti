window.PROFILE = {
  id: "timo", file: "kalorilaskuri", name: "Kalorilaskuri", hello: "⛳ Hei Timo!",
  icons: { title: "⛳", weight: "⚖️", kcal: "🍽️" },
  countdown: "päivää jäljellä", titleLabel: "Mihin lasket päiviä?", titleHint: "esim. Golfmatka", dateLabel: "Mikä päivä se on?",
  defaults: { title: "", sex: "m" },
  colors: { main: "#2F7D4F", deep: "#1F4030", over: "#D9603F", goal: "#C99A1E", pace: "#C99A1E", workout: "#2F7D4F", grid: "#DFDCC2" },
  sports: {
    golf: { emoji: "🏌️‍♂️", label: "Golf", net: 2.0, min: 240, durations: [60, 120, 180, 240, 300, 360] },
    laskettelu: { emoji: "⛷️", label: "Laskettelu", net: 2.0, min: 180, durations: [60, 120, 180, 240, 300, 360] },
    hiihto: { emoji: "🎿", label: "Hiihto", net: 5.6, min: 60 },
    squash: { emoji: "🎾", label: "Squash", net: 4.8, min: 60 },
    koti: { emoji: "🤸‍♂️", label: "Kotitreeni", net: 3.5, min: 30, durations: [20, 30, 40, 60, 90, 120] },
    kavely: { emoji: "🚶‍♂️", label: "Kävely", net: 2.0, min: 30 },
    juoksu: { emoji: "🏃‍♂️", label: "Juoksu", net: 5.6, min: 30 },
    muu: { emoji: "✨", label: "Muu", net: 2.8, min: 60, durations: [20, 30, 45, 60, 90, 120, 180, 240] }
  },
  drawHero(g, w, h) {
    const fillPath = (color, path) => { g.fillStyle = color; g.beginPath(); path(); g.fill(); };
    const grad = (y0, y1, stops) => { const r = g.createLinearGradient(0, y0, 0, y1); stops.forEach(([o, c]) => r.addColorStop(o, c)); return r; };
    g.fillStyle = grad(0, h * .7, [[0, "#A9D6EC"], [.6, "#DDF0F2"], [1, "#FBF1D3"]]); g.fillRect(0, 0, w, h);
    const sx = w * .15, sy = h * .26, sr = w * .06, glow = g.createRadialGradient(sx, sy, 0, sx, sy, sr * 3.5);
    glow.addColorStop(0, "rgba(255,238,170,.9)"); glow.addColorStop(1, "rgba(255,238,170,0)");
    fillPath(glow, () => g.arc(sx, sy, sr * 3.5, 0, 7)); fillPath("#FFE38F", () => g.arc(sx, sy, sr, 0, 7));
    const cloud = (x, y, s) => fillPath("rgba(255,255,255,.92)", () => [[0, 0, 1], [.9, -.35, 1.2], [1.9, 0, .95], [.95, .2, 1.1]].forEach(([dx, dy, r]) => { g.moveTo(x + dx * s + r * s, y + dy * s); g.arc(x + dx * s, y + dy * s, r * s, 0, 7); }));
    cloud(w * .72, h * .24, w * .032); cloud(w * .30, h * .15, w * .022);
    fillPath("#A9CDB4", () => { g.moveTo(0, h * .62); g.bezierCurveTo(w * .2, h * .46, w * .38, h * .54, w * .55, h * .60); g.bezierCurveTo(w * .72, h * .48, w * .9, h * .50, w, h * .56); g.lineTo(w, h); g.lineTo(0, h); });
    const tree = (x, base, s, c) => { g.fillStyle = "#6E5238"; g.fillRect(x - s * .05, base - s * .25, s * .1, s * .25); fillPath(c, () => { [[.15, .42], [.42, .34], [.68, .25]].forEach(([y, r]) => { g.moveTo(x - s * r, base - s * y); g.lineTo(x, base - s * (y + .42)); g.lineTo(x + s * r, base - s * y); }); }); };
    [[.03, .2], [.09, .26], [.155, .18], [.88, .2], [.94, .27], [.99, .21]].forEach(([x, s], i) => tree(w * x, h * .70, h * s, i % 2 ? "#3E7F54" : "#4F9164"));
    fillPath(grad(h * .62, h, [[0, "#8CC474"], [1, "#5FA657"]]), () => { g.moveTo(0, h * .68); g.bezierCurveTo(w * .3, h * .60, w * .6, h * .74, w, h * .66); g.lineTo(w, h); g.lineTo(0, h); });
    g.save(); g.beginPath(); g.moveTo(w * .30, h); g.bezierCurveTo(w * .36, h * .86, w * .60, h * .80, w * .70, h * .72); g.lineTo(w * .86, h * .72); g.bezierCurveTo(w * .86, h * .82, w * .74, h * .88, w * .72, h); g.clip();
    g.fillStyle = "#A5D586"; g.fillRect(0, 0, w, h); g.fillStyle = "rgba(255,255,255,.16)";
    for (let y = .70, i = 0; y < 1; y += .045, i++) if (i % 2) g.fillRect(0, h * y, w, h * .045);
    g.restore();
    fillPath("#C4E8A2", () => g.ellipse(w * .79, h * .735, w * .13, h * .038, 0, 0, 7));
    fillPath("#F3E3B3", () => g.ellipse(w * .54, h * .765, w * .06, h * .022, -.12, 0, 7));
    fillPath("#EAD79E", () => g.ellipse(w * .92, h * .82, w * .055, h * .022, .1, 0, 7));
    const fx = w * .82, fy = h * .738, top = h * .47;
    fillPath("#2C4A36", () => g.ellipse(fx, fy, 4.5, 1.8, 0, 0, 7));
    g.strokeStyle = "#FFFFFF"; g.lineWidth = 2.2; g.lineCap = "round"; g.beginPath(); g.moveTo(fx, fy); g.lineTo(fx, top); g.stroke();
    fillPath("#D9483B", () => { g.moveTo(fx + 1, top); g.quadraticCurveTo(fx + w * .05, top + h * .01, fx + w * .085, top + h * .045); g.quadraticCurveTo(fx + w * .04, top + h * .06, fx + 1, top + h * .085); });
    fillPath("rgba(30,60,40,.25)", () => g.ellipse(w * .745, h * .748, 4, 1.4, 0, 0, 7)); fillPath("#fff", () => g.arc(w * .745, h * .738, 3, 0, 7));
    const x = w * .19, b = h * .87, s = h * .27;
    fillPath("rgba(30,60,40,.22)", () => g.ellipse(x + s * .05, b, s * .36, s * .05, 0, 0, 7));
    const limb = (c, lw, pts) => { g.strokeStyle = c; g.lineWidth = s * lw; g.lineCap = g.lineJoin = "round"; g.beginPath(); pts.forEach(([px, py], i) => i ? g.lineTo(x + px * s, b - py * s) : g.moveTo(x + px * s, b - py * s)); g.stroke(); };
    limb("#6B7780", .022, [[-.05, .74], [-.42, .98]]); limb("#3B444A", .05, [[-.42, .98], [-.46, .92]]);
    limb("#F4F1E6", .105, [[-.02, .42], [-.13, .22], [-.15, .03]]); limb("#F4F1E6", .105, [[.03, .42], [.12, .22], [.14, .03]]);
    limb("#3B444A", .06, [[-.17, .015], [-.09, .015]]); limb("#3B444A", .06, [[.12, .015], [.21, .015]]);
    limb("#D9603F", .2, [[0, .48], [.01, .68]]); limb("#C24F31", .075, [[.07, .7], [.04, .82], [-.06, .75]]); limb("#E9B995", .06, [[-.03, .77], [-.07, .74]]);
    fillPath("#E9B995", () => g.arc(x + s * .05, b - s * .9, s * .085, 0, 7));
    fillPath("#FFFFFF", () => { g.arc(x + s * .05, b - s * .92, s * .09, Math.PI, 0); g.lineTo(x + s * .2, b - s * .905); g.lineTo(x + s * .14, b - s * .89); g.lineTo(x - s * .04, b - s * .9); });
    fillPath("#fff", () => g.arc(x + s * .32, b - s * .02, 2.6, 0, 7));
  }
};
