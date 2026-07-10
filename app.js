(() => {
  const data = window.DASHBOARD_DATA;
  const NS = "http://www.w3.org/2000/svg";
  const ink = "#111111";
  const blue = "#165dff";
  const paper = "#ffffff";
  const tooltip = document.getElementById("tooltip");

  function svgEl(name, attributes = {}, text = "") {
    const node = document.createElementNS(NS, name);
    Object.entries(attributes).forEach(([key, value]) => node.setAttribute(key, String(value)));
    if (text !== "") node.textContent = text;
    return node;
  }

  function format(value, digits = 1) {
    return Number(value).toLocaleString(undefined, {
      minimumFractionDigits: digits,
      maximumFractionDigits: digits,
    });
  }

  function escapeHtml(value) {
    const node = document.createElement("span");
    node.textContent = String(value);
    return node.innerHTML;
  }

  function positionTooltip(event, target) {
    const rect = target.getBoundingClientRect();
    const x = event?.clientX || rect.left + rect.width / 2;
    const y = event?.clientY || rect.top + rect.height / 2;
    const width = tooltip.offsetWidth || 250;
    const height = tooltip.offsetHeight || 100;
    tooltip.style.left = `${Math.min(window.innerWidth - width - 12, Math.max(12, x - width - 14))}px`;
    tooltip.style.top = `${Math.min(window.innerHeight - height - 12, Math.max(12, y + 14))}px`;
  }

  function showTooltip(html, event, target) {
    tooltip.innerHTML = html;
    tooltip.classList.add("visible");
    positionTooltip(event, target);
  }

  function hideTooltip() {
    tooltip.classList.remove("visible");
  }

  function attachTooltip(node, html) {
    node.addEventListener("pointerenter", (event) => showTooltip(html, event, node));
    node.addEventListener("pointermove", (event) => positionTooltip(event, node));
    node.addEventListener("pointerleave", hideTooltip);
    node.addEventListener("click", (event) => showTooltip(html, event, node));
  }

  function addTitle() {}

  function renderSeriesPanel(containerId, inputSeries, ariaLabel) {
    const container = document.getElementById(containerId);
    const plot = document.createElement("div");
    plot.className = "scientific-plot";
    const width = 1100;
    const height = 470;
    const margin = { top: 28, right: 230, bottom: 52, left: 76 };
    const innerW = width - margin.left - margin.right;
    const innerH = height - margin.top - margin.bottom;
    const yMin = 1;
    const yMax = 300;
    const colors = [
      "#061f4a", "#0a2f6b", "#0d3f8f", "#1151b3", "#1665d8",
      "#1f78e5", "#3289ec", "#4b99ee", "#67a8ec", "#83b6e8",
    ];
    const seriesWithColors = inputSeries.map((series, index) => ({
      ...series, color: colors[index],
    }));
    const x = (year) => margin.left + (year - 2000) / 25 * innerW;
    const y = (value) => {
      const clamped = Math.max(yMin, value);
      const fraction = (Math.log10(clamped) - Math.log10(yMin)) / (Math.log10(yMax) - Math.log10(yMin));
      return margin.top + innerH - fraction * innerH;
    };
    const svg = svgEl("svg", {
      viewBox: `0 0 ${width} ${height}`, role: "img",
      "aria-label": ariaLabel,
    });
    addTitle(svg, ariaLabel);

    [1, 3, 10, 30, 100, 300].forEach((tick) => {
      svg.appendChild(svgEl("line", {
        x1: margin.left, x2: width - margin.right, y1: y(tick), y2: y(tick), class: "grid-line",
      }));
      svg.appendChild(svgEl("text", {
        x: margin.left - 10, y: y(tick) + 4, "text-anchor": "end", class: "tick-label",
      }, tick === 1 ? "<1" : format(tick, 0)));
    });
    [2000, 2005, 2010, 2015, 2020, 2025].forEach((year) => {
      svg.appendChild(svgEl("text", {
        x: x(year), y: height - 13, "text-anchor": "middle", class: "tick-label",
      }, String(year)));
    });
    svg.appendChild(svgEl("text", {
      x: 15, y: margin.top + innerH / 2,
      transform: `rotate(-90 15 ${margin.top + innerH / 2})`,
      "text-anchor": "middle", class: "axis-label",
    }, "Abstracts per 1,000 · log scale"));

    seriesWithColors.forEach((series) => {
      const path = series.values.map((d, index) => {
        return `${index ? "L" : "M"}${x(d.year)},${y(d.rate)}`;
      }).join(" ");
      svg.appendChild(svgEl("path", {
        d: path, fill: "none", stroke: series.color, "stroke-width": 2.2,
        "stroke-linecap": "round", "stroke-linejoin": "round",
      }));
      const latest = series.values.at(-1);
      svg.appendChild(svgEl("circle", {
        cx: x(2025), cy: y(latest.rate), r: 3.2,
        fill: series.color, stroke: paper, "stroke-width": 1,
      }));
    });

    const labelRows = seriesWithColors.map((series) => ({
      series,
      naturalY: y(series.values.at(-1).rate),
      labelY: y(series.values.at(-1).rate),
    })).sort((a, b) => a.naturalY - b.naturalY);
    const minimumGap = 15;
    labelRows.forEach((row, index) => {
      if (index > 0) row.labelY = Math.max(row.naturalY, labelRows[index - 1].labelY + minimumGap);
    });
    const bottomLimit = margin.top + innerH;
    const overflow = labelRows.at(-1).labelY - bottomLimit;
    if (overflow > 0) labelRows.forEach((row) => { row.labelY -= overflow; });
    const labelX = width - margin.right + 24;
    labelRows.forEach(({ series, naturalY, labelY }) => {
      svg.appendChild(svgEl("path", {
        d: `M${x(2025) + 5},${naturalY} L${labelX - 8},${labelY}`,
        fill: "none", stroke: series.color, "stroke-width": 1.2,
      }));
      svg.appendChild(svgEl("text", {
        x: labelX, y: labelY + 4, class: "direct-label",
      }, series.label));
    });

    const crosshair = svgEl("line", {
      x1: x(2000), x2: x(2000), y1: margin.top, y2: margin.top + innerH,
      stroke: ink, "stroke-width": 1, visibility: "hidden",
    });
    svg.appendChild(crosshair);
    const hoverPoints = seriesWithColors.map((series) => {
      const point = svgEl("circle", {
        cx: x(2000), cy: y(series.values[0].rate), r: 4,
        fill: paper, stroke: series.color, "stroke-width": 2,
        visibility: "hidden", "pointer-events": "none",
      });
      svg.appendChild(point);
      return point;
    });

    const overlay = svgEl("rect", {
      x: margin.left, y: margin.top, width: innerW, height: innerH,
      fill: "transparent", class: "interactive-mark",
    });
    function updateHover(event) {
      const rect = svg.getBoundingClientRect();
      const svgX = (event.clientX - rect.left) / rect.width * width;
      const year = Math.max(2000, Math.min(2025, Math.round(2000 + (svgX - margin.left) / innerW * 25)));
      crosshair.setAttribute("x1", x(year));
      crosshair.setAttribute("x2", x(year));
      crosshair.setAttribute("visibility", "visible");
      const rows = seriesWithColors.map((series, index) => {
        const value = series.values[year - 2000];
        hoverPoints[index].setAttribute("cx", x(year));
        hoverPoints[index].setAttribute("cy", y(value.rate));
        hoverPoints[index].setAttribute("visibility", "visible");
        return { series, value };
      }).sort((a, b) => b.value.rate - a.value.rate);
      const rowHtml = rows.map(({ series, value }) => `
        <span class="tooltip-series" style="--series-color:${series.color}">
          <span><i></i>${series.label}</span>
          <strong>${format(value.rate, value.rate < 10 ? 2 : 1)}</strong>
          <small>${value.count.toLocaleString()}</small>
        </span>`).join("");
      showTooltip(`<span class="tooltip-title">FY${year}</span>
        <span class="tooltip-columns"><span>Term</span><span>per 1,000</span><span>n</span></span>
        ${rowHtml}`, event, overlay);
    }
    overlay.addEventListener("pointerenter", updateHover);
    overlay.addEventListener("pointermove", updateHover);
    overlay.addEventListener("click", updateHover);
    overlay.addEventListener("pointerleave", () => {
      crosshair.setAttribute("visibility", "hidden");
      hoverPoints.forEach((point) => point.setAttribute("visibility", "hidden"));
      hideTooltip();
    });
    svg.appendChild(overlay);
    plot.replaceChildren(svg);
    container.replaceChildren(plot);
  }

  function renderPangram() {
    const width = 980;
    const height = 360;
    const margin = { top: 30, right: 50, bottom: 55, left: 62 };
    const innerW = width - margin.left - margin.right;
    const innerH = height - margin.top - margin.bottom;
    const axisMax = 12;
    const x = (index) => margin.left + (index + 0.5) * innerW / data.pangram.length;
    const y = (value) => margin.top + innerH - value / axisMax * innerH;
    const barWidth = Math.min(130, innerW / data.pangram.length * 0.45);
    const svg = svgEl("svg", { viewBox: `0 0 ${width} ${height}` });
    addTitle(svg, "Detectable AI use (Pangram with sampling)");

    [0, 3, 6, 9, 12].forEach((tick) => {
      svg.appendChild(svgEl("line", {
        x1: margin.left, x2: width - margin.right, y1: y(tick), y2: y(tick), class: "grid-line",
      }));
      svg.appendChild(svgEl("text", {
        x: margin.left - 10, y: y(tick) + 4, "text-anchor": "end", class: "tick-label",
      }, `${tick}%`));
    });

    data.pangram.forEach((d, index) => {
      const cx = x(index);
      const fill = d.period === "2025" ? blue : ink;
      if (d.rate > 0) {
        svg.appendChild(svgEl("rect", {
          x: cx - barWidth / 2, y: y(d.rate), width: barWidth,
          height: y(0) - y(d.rate), fill,
        }));
      } else {
        svg.appendChild(svgEl("circle", { cx, cy: y(0), r: 4, fill }));
      }
      svg.appendChild(svgEl("line", {
        x1: cx, x2: cx, y1: y(d.ciLow), y2: y(d.ciHigh), stroke: ink, "stroke-width": 1.5,
      }));
      svg.appendChild(svgEl("line", {
        x1: cx - 7, x2: cx + 7, y1: y(d.ciHigh), y2: y(d.ciHigh), stroke: ink, "stroke-width": 1.5,
      }));
      svg.appendChild(svgEl("text", {
        x: cx, y: height - 26, "text-anchor": "middle", class: "axis-label",
      }, d.period));
      svg.appendChild(svgEl("text", {
        x: cx, y: Math.max(margin.top + 10, y(d.rate) - 11), "text-anchor": "middle",
        class: d.period === "2025" ? "value-label blue" : "value-label",
      }, `${d.detected}/${d.n} · ${format(d.rate, 1)}%`));

    });
    const crosshair = svgEl("line", {
      x1: x(0), x2: x(0), y1: margin.top, y2: margin.top + innerH,
      stroke: ink, "stroke-width": 1, visibility: "hidden",
    });
    const overlay = svgEl("rect", {
      x: margin.left, y: margin.top, width: innerW, height: innerH,
      fill: "transparent", class: "interactive-mark",
    });
    function updateHover(event) {
      const rect = svg.getBoundingClientRect();
      const svgX = (event.clientX - rect.left) / rect.width * width;
      const rawIndex = (svgX - margin.left) / innerW * data.pangram.length - 0.5;
      const index = Math.max(0, Math.min(data.pangram.length - 1, Math.round(rawIndex)));
      const value = data.pangram[index];
      crosshair.setAttribute("x1", x(index));
      crosshair.setAttribute("x2", x(index));
      crosshair.setAttribute("visibility", "visible");
      showTooltip(`<span class="tooltip-title">FY${value.period}</span>
        <strong>${value.detected}/${value.n}</strong> classified AI or AI-assisted<br>
        ${format(value.rate, 1)}% · 95% CI ${format(value.ciLow, 1)}–${format(value.ciHigh, 1)}%`, event, overlay);
    }
    overlay.addEventListener("pointerenter", updateHover);
    overlay.addEventListener("pointermove", updateHover);
    overlay.addEventListener("click", updateHover);
    overlay.addEventListener("pointerleave", () => {
      crosshair.setAttribute("visibility", "hidden");
      hideTooltip();
    });
    svg.appendChild(crosshair);
    svg.appendChild(overlay);
    document.getElementById("pangram-chart").replaceChildren(svg);
  }

  function renderAnchorChart() {
    const width = 980;
    const height = 390;
    const margin = { top: 25, right: 90, bottom: 48, left: 62 };
    const innerW = width - margin.left - margin.right;
    const innerH = height - margin.top - margin.bottom;
    const latestYear = Math.max(...data.anchors.minority.map((d) => d.year));
    const x = (year) => margin.left + (year - 2000) / (latestYear - 2000) * innerW;
    const y = (value) => margin.top + innerH - value / 40 * innerH;
    const svg = svgEl("svg", { viewBox: `0 0 ${width} ${height}` });
    addTitle(svg, "Gender and minority language");

    [0, 10, 20, 30, 40].forEach((tick) => {
      svg.appendChild(svgEl("line", {
        x1: margin.left, x2: width - margin.right, y1: y(tick), y2: y(tick), class: "grid-line",
      }));
      svg.appendChild(svgEl("text", {
        x: margin.left - 10, y: y(tick) + 4, "text-anchor": "end", class: "tick-label",
      }, String(tick)));
    });
    [2000, 2005, 2010, 2015, 2020, 2025, ...(latestYear > 2025 ? [latestYear] : [])].forEach((year) => {
      svg.appendChild(svgEl("text", {
        x: x(year), y: height - 13, "text-anchor": "middle", class: "tick-label",
      }, String(year)));
    });
    svg.appendChild(svgEl("text", {
      x: 14, y: margin.top + innerH / 2,
      transform: `rotate(-90 14 ${margin.top + innerH / 2})`,
      "text-anchor": "middle", class: "axis-label",
    }, "Abstracts per 1,000"));

    [["minority", blue], ["gender", ink]].forEach(([key, color]) => {
      const values = data.anchors[key];
      const pre2025 = values.filter((d) => d.year < 2025);
      const pre2025Average = pre2025.reduce((sum, d) => sum + d.rate, 0) / pre2025.length;
      svg.appendChild(svgEl("line", {
        x1: margin.left, x2: width - margin.right,
        y1: y(pre2025Average), y2: y(pre2025Average),
        stroke: color, "stroke-width": 1.2, "stroke-dasharray": "4 4", opacity: 0.7,
      }));
      svg.appendChild(svgEl("text", {
        x: width - margin.right + 8, y: y(pre2025Average) + 4,
        "text-anchor": "start", class: key === "minority" ? "direct-label blue" : "direct-label",
      }, `FY2000–24 avg ${format(pre2025Average, 1)}`));
      const historical = values.filter((d) => !d.provisional);
      const path = historical.map((d, index) => `${index ? "L" : "M"}${x(d.year)},${y(d.rate)}`).join(" ");
      svg.appendChild(svgEl("path", {
        d: path, fill: "none", stroke: color, "stroke-width": 2.6,
        "stroke-linecap": "round", "stroke-linejoin": "round",
      }));
      const latest = values.at(-1);
      if (latest.provisional && historical.length) {
        const previous = historical.at(-1);
        svg.appendChild(svgEl("path", {
          d: `M${x(previous.year)},${y(previous.rate)} L${x(latest.year)},${y(latest.rate)}`,
          fill: "none", stroke: color, "stroke-width": 2.2, "stroke-dasharray": "5 4",
          "stroke-linecap": "round", opacity: 0.8,
        }));
      }
      values.forEach((d) => {
        const point = svgEl("circle", {
          cx: x(d.year), cy: y(d.rate), r: d.provisional || d.year === 2025 ? 4.2 : 2.6,
          fill: d.provisional ? paper : (d.year === 2025 ? color : paper), stroke: color,
          "stroke-width": 1.4, class: "interactive-mark",
        });
        svg.appendChild(point);
      });
      svg.appendChild(svgEl("text", {
        x: x(latest.year) + 9, y: y(latest.rate) + 4,
        class: key === "minority" ? "direct-label blue" : "direct-label",
      }, `${key} ${format(latest.rate, 1)}${latest.provisional ? " · partial" : ""}`));
    });
    const crosshair = svgEl("line", {
      x1: x(2000), x2: x(2000), y1: margin.top, y2: margin.top + innerH,
      stroke: ink, "stroke-width": 1, visibility: "hidden",
    });
    const overlay = svgEl("rect", {
      x: margin.left, y: margin.top, width: innerW, height: innerH,
      fill: "transparent", class: "interactive-mark",
    });
    function updateHover(event) {
      const rect = svg.getBoundingClientRect();
      const svgX = (event.clientX - rect.left) / rect.width * width;
      const year = Math.max(2000, Math.min(latestYear, Math.round(2000 + (svgX - margin.left) / innerW * (latestYear - 2000))));
      crosshair.setAttribute("x1", x(year));
      crosshair.setAttribute("x2", x(year));
      crosshair.setAttribute("visibility", "visible");
      const rows = ["minority", "gender"].map((key) => {
        const value = data.anchors[key].find((d) => d.year === year);
        return `<span class="tooltip-series" style="--series-color:${key === "minority" ? blue : ink}">
          <span><i></i>${key[0].toUpperCase() + key.slice(1)}</span>
          <strong>${format(value.rate, 2)}</strong><small>${value.count.toLocaleString()}</small>
        </span>`;
      }).join("");
      const provisional = data.anchors.minority.find((d) => d.year === year)?.provisional;
      showTooltip(`<span class="tooltip-title">FY${year}${provisional ? " · partial" : ""}</span>
        <span class="tooltip-columns"><span>Term</span><span>per 1,000</span><span>n</span></span>${rows}`, event, overlay);
    }
    overlay.addEventListener("pointerenter", updateHover);
    overlay.addEventListener("pointermove", updateHover);
    overlay.addEventListener("click", updateHover);
    overlay.addEventListener("pointerleave", () => {
      crosshair.setAttribute("visibility", "hidden");
      hideTooltip();
    });
    svg.appendChild(crosshair);
    svg.appendChild(overlay);
    document.getElementById("anchor-chart").replaceChildren(svg);
  }

  function renderDeiRates() {
    const width = 980;
    const height = 390;
    const margin = { top: 26, right: 96, bottom: 48, left: 62 };
    const innerW = width - margin.left - margin.right;
    const innerH = height - margin.top - margin.bottom;
    const latestYear = Math.max(...data.dei.annual.map((d) => d.year));
    const x = (year) => margin.left + (year - 2000) / (latestYear - 2000) * innerW;
    const y = (value) => margin.top + innerH - value / 20 * innerH;
    const svg = svgEl("svg", { viewBox: `0 0 ${width} ${height}` });
    addTitle(svg, "DEI wording and themes");

    [0, 5, 10, 15, 20].forEach((tick) => {
      svg.appendChild(svgEl("line", {
        x1: margin.left, x2: width - margin.right, y1: y(tick), y2: y(tick), class: "grid-line",
      }));
      svg.appendChild(svgEl("text", {
        x: margin.left - 9, y: y(tick) + 4, "text-anchor": "end", class: "tick-label",
      }, `${tick}%`));
    });
    [2000, 2005, 2010, 2015, 2020, 2025, ...(latestYear > 2025 ? [latestYear] : [])].forEach((year) => {
      svg.appendChild(svgEl("text", {
        x: x(year), y: height - 13, "text-anchor": "middle", class: "tick-label",
      }, String(year)));
    });

    [
      { key: "explicitRate", count: "explicitCount", label: "Explicit", color: blue },
      { key: "classifierRate", count: "classifierCount", label: "Masked classifier", color: ink },
    ].forEach((series) => {
      const historical = data.dei.annual.filter((d) => !d.provisional);
      const path = historical.map((d, index) => `${index ? "L" : "M"}${x(d.year)},${y(d[series.key])}`).join(" ");
      svg.appendChild(svgEl("path", {
        d: path, fill: "none", stroke: series.color, "stroke-width": 2.6,
        "stroke-linecap": "round", "stroke-linejoin": "round",
      }));
      const latest = data.dei.annual.at(-1);
      if (latest.provisional && historical.length) {
        const previous = historical.at(-1);
        svg.appendChild(svgEl("path", {
          d: `M${x(previous.year)},${y(previous[series.key])} L${x(latest.year)},${y(latest[series.key])}`,
          fill: "none", stroke: series.color, "stroke-width": 2.2, "stroke-dasharray": "5 4",
          "stroke-linecap": "round", opacity: 0.8,
        }));
      }
      data.dei.annual.forEach((d) => {
        const point = svgEl("circle", {
          cx: x(d.year), cy: y(d[series.key]), r: d.provisional || d.year === 2025 ? 4.2 : 3,
          fill: d.provisional ? paper : (d.year === 2025 ? series.color : paper),
          stroke: series.color, "stroke-width": 1.5, class: "interactive-mark",
        });
        svg.appendChild(point);
      });
      svg.appendChild(svgEl("text", {
        x: x(latest.year) + 8, y: y(latest[series.key]) + 4,
        class: series.color === blue ? "direct-label blue" : "direct-label",
      }, `${series.label} ${format(latest[series.key], 1)}%${latest.provisional ? " · partial" : ""}`));
    });
    const crosshair = svgEl("line", {
      x1: x(2000), x2: x(2000), y1: margin.top, y2: margin.top + innerH,
      stroke: ink, "stroke-width": 1, visibility: "hidden",
    });
    const overlay = svgEl("rect", {
      x: margin.left, y: margin.top, width: innerW, height: innerH,
      fill: "transparent", class: "interactive-mark",
    });
    function updateHover(event) {
      const rect = svg.getBoundingClientRect();
      const svgX = (event.clientX - rect.left) / rect.width * width;
      const year = Math.max(2000, Math.min(latestYear, Math.round(2000 + (svgX - margin.left) / innerW * (latestYear - 2000))));
      crosshair.setAttribute("x1", x(year));
      crosshair.setAttribute("x2", x(year));
      crosshair.setAttribute("visibility", "visible");
      const rows = [
        { key: "explicitRate", count: "explicitCount", label: "Explicit", color: blue },
      { key: "classifierRate", count: "classifierCount", label: "Masked classifier", color: ink },
      ].map((series) => {
        const value = data.dei.annual.find((d) => d.year === year);
        return `<span class="tooltip-series" style="--series-color:${series.color}">
          <span><i></i>${series.label}</span>
          <strong>${format(value[series.key], 1)}%</strong><small>${value[series.count].toLocaleString()}</small>
        </span>`;
      }).join("");
      const provisional = data.dei.annual.find((d) => d.year === year)?.provisional;
      showTooltip(`<span class="tooltip-title">FY${year}${provisional ? " · partial" : ""}</span>
        <span class="tooltip-columns"><span>Series</span><span>rate</span><span>n</span></span>${rows}`, event, overlay);
    }
    overlay.addEventListener("pointerenter", updateHover);
    overlay.addEventListener("pointermove", updateHover);
    overlay.addEventListener("click", updateHover);
    overlay.addEventListener("pointerleave", () => {
      crosshair.setAttribute("visibility", "hidden");
      hideTooltip();
    });
    svg.appendChild(crosshair);
    svg.appendChild(overlay);
    document.getElementById("dei-rate-chart").replaceChildren(svg);
  }

  function initializeAbstractTool() {
    const classifier = window.DEI_CLASSIFIER;
    const form = document.getElementById("abstract-form");
    const input = document.getElementById("abstract-input");
    const sampleContext = document.getElementById("sample-context");
    const explicitResult = document.getElementById("explicit-result");
    const explicitTerms = document.getElementById("explicit-terms");
    const classifierResult = document.getElementById("classifier-result");
    const classifierDetail = document.getElementById("classifier-detail");
    const evidenceContainer = document.getElementById("classifier-evidence");
    const randomButton = document.getElementById("random-abstract");
    let sampleIndex = 0;

    function loadSample(sample) {
      input.value = sample.abstract.replace(/\s+/g, " ").trim();
      sampleContext.textContent = `Sample ${sampleIndex + 1} of ${classifier.samples.length}: FY${sample.year}`;
    }

    function renderEvidence(result) {
      const { evidence } = result;
      if (!evidence.tokens.length) {
        const empty = document.createElement("p");
        empty.className = "evidence-empty";
        empty.textContent = "No positive masked-classifier features from this abstract were present in the retained model.";
        evidenceContainer.replaceChildren(empty);
        return;
      }

      const tokenGroups = new Map();
      evidence.tokens.forEach((token) => {
        const group = tokenGroups.get(token.sentenceIndex) || [];
        group.push({ ...token, type: "feature" });
        tokenGroups.set(token.sentenceIndex, group);
      });
      const continuousText = document.createElement("div");
      continuousText.className = "evidence-text";
      evidence.sentences.forEach((sentence) => {
        const sentenceNode = document.createElement("span");
        sentenceNode.className = `evidence-sentence${sentence.strongest ? " strongest" : ""}`;
        const annotations = [
          ...(tokenGroups.get(sentence.index) || []),
          ...evidence.explicitRanges
            .filter((range) => range.start >= sentence.start && range.start < sentence.end)
            .map((range) => ({ ...range, type: "explicit" })),
        ]
          .sort((left, right) => left.start - right.start);
        let cursor = sentence.start;
        annotations.forEach((annotation) => {
          if (annotation.start < cursor || annotation.end > sentence.end) return;
          sentenceNode.append(document.createTextNode(evidence.text.slice(cursor, annotation.start)));
          const mark = document.createElement("mark");
          mark.textContent = evidence.text.slice(annotation.start, annotation.end);
          if (annotation.type === "explicit") {
            mark.className = "explicit-term";
            mark.setAttribute("aria-label", `${mark.textContent}: explicit term masked before classifier scoring`);
            attachTooltip(mark, `<span class="tooltip-title">Explicit term match</span>Masked before classifier scoring`);
          } else {
            mark.className = `evidence-term${annotation.strength >= 0.66 ? " high" : annotation.strength >= 0.33 ? " medium" : ""}`;
            const featureRows = annotation.features.slice(0, 4).map((feature) => (
              `${escapeHtml(feature.feature)} <strong>+${feature.contribution.toFixed(3)}</strong>`
            )).join("<br>");
            mark.setAttribute(
              "aria-label",
              `${mark.textContent}: positive classifier contribution ${annotation.contribution.toFixed(3)}`,
            );
            attachTooltip(mark, `<span class="tooltip-title">Positive masked-classifier evidence · log-odds</span>${featureRows}`);
          }
          sentenceNode.append(mark);
          cursor = annotation.end;
        });
        sentenceNode.append(document.createTextNode(evidence.text.slice(cursor, sentence.end)));
        if (sentence.strongest) {
          sentenceNode.setAttribute(
            "aria-label",
            `Strong classifier sentence: positive contribution ${sentence.positiveContribution.toFixed(3)}`,
          );
          attachTooltip(
            sentenceNode,
            `<span class="tooltip-title">Strong classifier sentence</span>+${sentence.positiveContribution.toFixed(3)} positive log-odds`,
          );
        }
        continuousText.append(sentenceNode);
      });
      evidenceContainer.replaceChildren(continuousText);
    }

    function renderAnalysis() {
      const text = input.value.replace(/\s+/g, " ").trim();
      if (!text) {
        explicitResult.textContent = "Enter an abstract";
        explicitTerms.textContent = "";
        classifierResult.textContent = "—";
        classifierDetail.textContent = "";
        evidenceContainer.replaceChildren();
        return;
      }
      input.value = text;
      const result = classifier.analyze(text);
      explicitResult.replaceChildren(...result.matches.map((term) => {
        const pill = document.createElement("span");
        pill.className = "explicit-term-pill";
        pill.textContent = term;
        return pill;
      }));
      explicitTerms.textContent = result.matches.length ? "" : "None of the 71 explicit terms";

      const percent = 100 * result.probability;
      classifierResult.textContent = `${Math.round(percent)}% · ${result.classifierPositive ? "Classified" : "Not classified"}`;
      classifierResult.classList.toggle("blue", result.classifierPositive);
      classifierDetail.textContent = `Classification threshold: ${(100 * result.threshold).toFixed(1)}% · explicit terms masked before scoring`;
      renderEvidence(result);
    }

    form.addEventListener("submit", (event) => {
      event.preventDefault();
      renderAnalysis();
    });
    randomButton.addEventListener("click", () => {
      const sampleCount = classifier.samples.length;
      const offset = sampleCount > 1 ? 1 + Math.floor(Math.random() * (sampleCount - 1)) : 0;
      sampleIndex = (sampleIndex + offset) % sampleCount;
      loadSample(classifier.samples[sampleIndex]);
      renderAnalysis();
    });
    loadSample(classifier.samples[0]);
    renderAnalysis();
  }

  const writingSeries = data.termPanels
    .find((panel) => panel.id === "style")
    .groups.flatMap((group) => group.series);
  renderSeriesPanel(
    "science-trends",
    data.scientificTerms,
    "Ten significantly increasing scientific terms from 2000 to 2025 on a logarithmic scale",
  );
  renderSeriesPanel(
    "style-trends",
    writingSeries,
    "Ten significantly increasing writing-style terms from 2000 to 2025 on a logarithmic scale",
  );
  renderPangram();
  renderAnchorChart();
  renderDeiRates();
  initializeAbstractTool();
})();
