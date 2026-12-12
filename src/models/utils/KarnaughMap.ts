import { VerilogCircuitConverter } from "./VerilogCircuitConverter";

export class KarnaughMap {
  private truthTable: { inputs: boolean[]; outputs: boolean[] }[];
  private inputCount: number;

  private kmap: boolean[][];
  private groups: { cells: { row: number; col: number }[]; term: string }[] = [];
  private inputLabels: string[] = [];
  private outputLabels: string[] = [];

  constructor(
    truthTable: { inputs: boolean[]; outputs: boolean[] }[],
    inputLabels: string[],
    outputLabels: string[],
    outputIndex = 0
  ) {
    this.truthTable = truthTable;
    this.inputLabels = inputLabels;
    this.outputLabels = outputLabels;
    this.inputCount = truthTable[0]?.inputs.length || 0;

    this.kmap = this.createKMap(outputIndex);
  }

  private createKMap(outputIndex: number): boolean[][] {
    let rows = 1;
    let cols = 1;

    if (this.inputCount === 1) {
      rows = 1;
      cols = 2;
    } else if (this.inputCount === 2) {
      rows = 2;
      cols = 2;
    } else if (this.inputCount === 3) {
      rows = 2;
      cols = 4;
    } else if (this.inputCount === 4) {
      rows = 4;
      cols = 4;
    }

    const kmap: boolean[][] = Array(rows)
      .fill(null)
      .map(() => Array(cols).fill(false));

    for (let i = 0; i < this.truthTable.length; i++) {
      const inputs = this.truthTable[i].inputs;
      const output = this.truthTable[i].outputs[outputIndex];

      const { row, col } = this.getKMapIndices(inputs);

      kmap[row][col] = output;
    }

    return kmap;
  }

  private getKMapIndices(inputs: boolean[]): { row: number; col: number } {
    if (this.inputCount === 1) {
      return {
        row: 0,
        col: inputs[0] ? 1 : 0,
      };
    } else if (this.inputCount === 2) {
      return {
        row: inputs[0] ? 1 : 0,
        col: inputs[1] ? 1 : 0,
      };
    } else if (this.inputCount === 3) {
      return {
        row: inputs[0] ? 1 : 0,
        col: this.getBinaryToGrayIndex((inputs[1] ? 2 : 0) + (inputs[2] ? 1 : 0)),
      };
    } else if (this.inputCount === 4) {
      return {
        row: this.getBinaryToGrayIndex((inputs[0] ? 2 : 0) + (inputs[1] ? 1 : 0)),
        col: this.getBinaryToGrayIndex((inputs[2] ? 2 : 0) + (inputs[3] ? 1 : 0)),
      };
    }

    return { row: 0, col: 0 };
  }

  private getBinaryToGrayIndex(binary: number): number {
    const grayCodeIndices = [0, 1, 3, 2];
    return grayCodeIndices[binary];
  }

  public findMinimalGroups(): string {
    this.groups = [];

    const rows = this.kmap.length;
    const cols = this.kmap[0].length;

    const allMinterms = this.getAllMinterms();
    if (allMinterms.length === 0) {
      return this.kmap.length > 0 && this.kmap[0].length > 0 ? "0" : "";
    }

    if (this.isAllOnes()) {
      return "1";
    }

    const candidateGroups: { cells: { row: number; col: number }[]; term: string }[] = [];

    for (let size = Math.min(16, rows * cols); size >= 1; size /= 2) {
      if (size < 1) break;

      if (rows > 1 && cols > 1 && size >= 4) {
        const corners = [
          { row: 0, col: 0 },
          { row: 0, col: cols - 1 },
          { row: rows - 1, col: 0 },
          { row: rows - 1, col: cols - 1 },
        ];

        const allCornersOne = corners.every(c => this.kmap[c.row][c.col]);

        if (allCornersOne) {
          candidateGroups.push({
            cells: [...corners],
            term: this.generateTermForGroup(corners),
          });
        }
      }

      this.findEdgeWrappingGroups(candidateGroups, rows, cols);

      for (let height = 1; height <= rows; height++) {
        if (rows % height !== 0) continue;

        const width = size / height;
        if (width > cols || width < 1 || Math.floor(width) !== width) continue;

        for (let r = 0; r < rows; r++) {
          for (let c = 0; c < cols; c++) {
            if (this.canFormRectangularGroup(r, c, height, width)) {
              const cells: { row: number; col: number }[] = [];
              for (let dr = 0; dr < height; dr++) {
                for (let dc = 0; dc < width; dc++) {
                  cells.push({ row: (r + dr) % rows, col: (c + dc) % cols });
                }
              }

              candidateGroups.push({
                cells: cells,
                term: this.generateTermForGroup(cells),
              });
            }
          }
        }
      }
    }

    candidateGroups.sort(
      (a, b) => b.cells.length - a.cells.length || a.term.length - b.term.length
    );

    this.selectOptimalGroups(candidateGroups, allMinterms);

    return this.generateBooleanExpression();
  }

  private selectOptimalGroups(
    candidateGroups: { cells: { row: number; col: number }[]; term: string }[],
    allMinterms: { row: number; col: number }[]
  ): void {
    const mintermKeys = allMinterms.map(m => `${m.row},${m.col}`);
    const mintermSet = new Set(mintermKeys);

    const mintermCoverage = new Map<
      string,
      { cells: { row: number; col: number }[]; term: string }[]
    >();
    mintermKeys.forEach(key => mintermCoverage.set(key, []));

    candidateGroups.forEach(group => {
      group.cells.forEach(cell => {
        const key = `${cell.row},${cell.col}`;
        if (mintermSet.has(key)) {
          const coverage = mintermCoverage.get(key) || [];
          coverage.push(group);
          mintermCoverage.set(key, coverage);
        }
      });
    });

    const essentialGroups = new Set<{ cells: { row: number; col: number }[]; term: string }>();
    mintermCoverage.forEach(groups => {
      if (groups.length === 1) {
        essentialGroups.add(groups[0]);
      }
    });

    const selectedGroups = Array.from(essentialGroups);

    const coveredMinterms = new Set<string>();
    selectedGroups.forEach(group => {
      group.cells.forEach(cell => {
        const key = `${cell.row},${cell.col}`;
        if (mintermSet.has(key)) {
          coveredMinterms.add(key);
        }
      });
    });

    while (coveredMinterms.size < mintermSet.size) {
      let bestGroup = null;
      let maxNewCovered = -1;

      for (const group of candidateGroups) {
        if (selectedGroups.includes(group)) continue;

        let newCovered = 0;
        group.cells.forEach(cell => {
          const key = `${cell.row},${cell.col}`;
          if (mintermSet.has(key) && !coveredMinterms.has(key)) {
            newCovered++;
          }
        });

        if (newCovered > maxNewCovered) {
          maxNewCovered = newCovered;
          bestGroup = group;
        }
      }

      if (bestGroup && maxNewCovered > 0) {
        selectedGroups.push(bestGroup);
        bestGroup.cells.forEach(cell => {
          const key = `${cell.row},${cell.col}`;
          if (mintermSet.has(key)) {
            coveredMinterms.add(key);
          }
        });
      } else {
        break;
      }
    }

    this.groups = selectedGroups;
  }

  private findEdgeWrappingGroups(
    candidateGroups: { cells: { row: number; col: number }[]; term: string }[],
    rows: number,
    cols: number
  ): void {
    for (let r = 0; r < rows; r++) {
      for (let size = Math.min(cols, 8); size >= 2; size /= 2) {
        if (size < 2) continue;

        let canForm = true;
        for (let c = 0; c < size; c++) {
          const colIdx = (cols - 1 + c) % cols;
          if (!this.kmap[r][colIdx]) {
            canForm = false;
            break;
          }
        }

        if (canForm) {
          const cells: { row: number; col: number }[] = [];
          for (let c = 0; c < size; c++) {
            const colIdx = (cols - 1 + c) % cols;
            cells.push({ row: r, col: colIdx });
          }
          candidateGroups.push({
            cells: cells,
            term: this.generateTermForGroup(cells),
          });
        }
      }
    }

    for (let c = 0; c < cols; c++) {
      for (let size = Math.min(rows, 8); size >= 2; size /= 2) {
        if (size < 2) continue;

        let canForm = true;
        for (let r = 0; r < size; r++) {
          const rowIdx = (rows - 1 + r) % rows;
          if (!this.kmap[rowIdx][c]) {
            canForm = false;
            break;
          }
        }

        if (canForm) {
          const cells: { row: number; col: number }[] = [];
          for (let r = 0; r < size; r++) {
            const rowIdx = (rows - 1 + r) % rows;
            cells.push({ row: rowIdx, col: c });
          }
          candidateGroups.push({
            cells: cells,
            term: this.generateTermForGroup(cells),
          });
        }
      }
    }
  }

  private canFormRectangularGroup(
    startRow: number,
    startCol: number,
    height: number,
    width: number
  ): boolean {
    const rows = this.kmap.length;
    const cols = this.kmap[0].length;

    for (let r = 0; r < height; r++) {
      for (let c = 0; c < width; c++) {
        const rowIdx = (startRow + r) % rows;
        const colIdx = (startCol + c) % cols;

        if (!this.kmap[rowIdx][colIdx]) {
          return false;
        }
      }
    }
    return true;
  }

  private getAllMinterms(): { row: number; col: number }[] {
    const minterms: { row: number; col: number }[] = [];
    if (!this.kmap || this.kmap.length === 0) return minterms;
    for (let r = 0; r < this.kmap.length; r++) {
      for (let c = 0; c < this.kmap[0].length; c++) {
        if (this.kmap[r][c]) {
          minterms.push({ row: r, col: c });
        }
      }
    }
    return minterms;
  }

  private generateTermForGroup(cells: { row: number; col: number }[]): string {
    if (cells.length === 0) return "";

    const variableStates: (boolean | null)[] = Array(this.inputCount).fill(null);

    const firstCell = cells[0];
    const firstInputs = this.getCellInputValues(firstCell.row, firstCell.col);

    for (let i = 0; i < this.inputCount; i++) {
      variableStates[i] = firstInputs[i];
    }

    for (let i = 1; i < cells.length; i++) {
      const cell = cells[i];
      const inputs = this.getCellInputValues(cell.row, cell.col);

      for (let j = 0; j < this.inputCount; j++) {
        if (inputs[j] !== variableStates[j]) {
          variableStates[j] = null;
        }
      }
    }

    let term = "";
    for (let i = 0; i < this.inputCount; i++) {
      if (variableStates[i] !== null) {
        if (term) term += " ∧ ";

        const varName = this.inputLabels[i];
        term += variableStates[i] ? varName : `¬${varName}`;
      }
    }

    return term || "1";
  }

  private getCellInputValues(row: number, col: number): boolean[] {
    const inputs: boolean[] = [];

    if (this.inputCount === 1) {
      inputs.push(col === 1);
    } else if (this.inputCount === 2) {
      inputs.push(row === 1);
      inputs.push(col === 1);
    } else if (this.inputCount === 3) {
      inputs.push(row === 1);

      if (col === 0) {
        inputs.push(false);
        inputs.push(false);
      } else if (col === 1) {
        inputs.push(false);
        inputs.push(true);
      } else if (col === 3) {
        inputs.push(true);
        inputs.push(false);
      } else if (col === 2) {
        inputs.push(true);
        inputs.push(true);
      }
    } else if (this.inputCount === 4) {
      if (row === 0) {
        inputs.push(false);
        inputs.push(false);
      } else if (row === 1) {
        inputs.push(false);
        inputs.push(true);
      } else if (row === 3) {
        inputs.push(true);
        inputs.push(false);
      } else if (row === 2) {
        inputs.push(true);
        inputs.push(true);
      }

      if (col === 0) {
        inputs.push(false);
        inputs.push(false);
      } else if (col === 1) {
        inputs.push(false);
        inputs.push(true);
      } else if (col === 3) {
        inputs.push(true);
        inputs.push(false);
      } else if (col === 2) {
        inputs.push(true);
        inputs.push(true);
      }
    }

    return inputs;
  }

  private generateBooleanExpression(): string {
    if (this.groups.length === 0) {
      if (this.getAllMinterms().length === 0 && this.kmap.length > 0 && this.kmap[0].length > 0)
        return "0";

      if (this.isAllOnes()) return "1";

      return this.kmap.length > 0 && this.kmap[0].length > 0 ? "0" : "";
    }

    if (this.isAllOnes()) {
      if (
        this.groups.some(g => g.term === "1" && g.cells.length === this.getAllMinterms().length)
      ) {
        return "1";
      }

      return "1";
    }

    const uniqueTerms = new Set<string>();
    this.groups.forEach(group => {
      if (group.term) {
        uniqueTerms.add(group.term);
      }
    });

    if (uniqueTerms.has("1")) {
      const groupCoveringAll = this.groups.find(
        g => g.term === "1" && g.cells.length === this.getAllMinterms().length
      );
      if (groupCoveringAll) return "1";

      if (uniqueTerms.size > 1) uniqueTerms.delete("1");
    }

    if (uniqueTerms.size === 0) {
      return this.isAllOnes() ? "1" : "0";
    }

    const sortedTerms = Array.from(uniqueTerms).sort();

    let expression = "";
    for (let i = 0; i < sortedTerms.length; i++) {
      if (expression) expression += " ∨ ";
      const term = sortedTerms[i];

      expression += term.includes(" ∧ ") && sortedTerms.length > 1 ? `(${term})` : term;
    }

    return expression;
  }

  private isAllOnes(): boolean {
    if (!this.kmap || this.kmap.length === 0 || this.kmap[0].length === 0) return false;
    const totalCells = this.kmap.length * this.kmap[0].length;
    return this.getAllMinterms().length === totalCells;
  }

  public renderKMap(): HTMLElement {
    const container = document.createElement("div");
    container.className = "kmap-container";

    const title = document.createElement("h3");
    title.textContent = `Output ${this.outputLabels[0]}`;
    container.appendChild(title);

    const varsDisplay = document.createElement("div");
    varsDisplay.className = "kmap-vars";

    let varsText = "";
    if (this.inputCount <= 2) {
      varsText = `Variables: ${this.inputLabels.join(", ")}`;
    } else if (this.inputCount === 3) {
      const rowVars = [this.inputLabels[0]];
      const colVars = [this.inputLabels[1], this.inputLabels[2]];
      varsText = `Rows: ${rowVars[0]} · Columns: ${colVars.join(", ")}`;
    } else if (this.inputCount === 4) {
      const rowVars = [this.inputLabels[0], this.inputLabels[1]];
      const colVars = [this.inputLabels[2], this.inputLabels[3]];
      varsText = `Rows: ${rowVars.join(", ")} · Columns: ${colVars.join(", ")}`;
    } else {
      const rowVars = this.inputLabels.slice(0, Math.floor(this.inputCount / 2));
      const colVars = this.inputLabels.slice(Math.floor(this.inputCount / 2));
      varsText = `Rows: ${rowVars.join(", ")} · Columns: ${colVars.join(", ")}`;
    }
    varsDisplay.textContent = varsText;

    container.appendChild(varsDisplay);

    const tableWrapper = document.createElement("div");
    tableWrapper.className = "kmap-table-wrap";

    const table = document.createElement("table");
    table.className = "kmap-table";

    const headerRow = document.createElement("tr");

    const cornerCell = document.createElement("th");
    cornerCell.className = "kmap-corner";

    const line = document.createElement("div");
    line.className = "kmap-corner-line";
    cornerCell.appendChild(line);

    const topTriangle = document.createElement("div");
    topTriangle.className = "kmap-corner-col";
    const bottomTriangle = document.createElement("div");
    bottomTriangle.className = "kmap-corner-row";

    if (this.inputCount === 3) {
      bottomTriangle.textContent = this.inputLabels[0];
      topTriangle.textContent = this.inputLabels.slice(1, 3).join("");
    } else if (this.inputCount === 4) {
      bottomTriangle.textContent = this.inputLabels.slice(0, 2).join("");
      topTriangle.textContent = this.inputLabels.slice(2, 4).join("");
    } else if (this.inputCount === 2) {
      bottomTriangle.textContent = this.inputLabels[0];
      topTriangle.textContent = this.inputLabels[1];
    }

    cornerCell.appendChild(topTriangle);
    cornerCell.appendChild(bottomTriangle);
    headerRow.appendChild(cornerCell);

    const cols = this.kmap[0].length;
    for (let c = 0; c < cols; c++) {
      const th = document.createElement("th");
      th.textContent = this.getColumnHeader(c);
      headerRow.appendChild(th);
    }

    table.appendChild(headerRow);

    const rows = this.kmap.length;
    for (let r = 0; r < rows; r++) {
      const tr = document.createElement("tr");

      const rowHeader = document.createElement("th");
      rowHeader.textContent = this.getRowHeader(r);
      tr.appendChild(rowHeader);

      for (let c = 0; c < cols; c++) {
        const td = document.createElement("td");

        const square = document.createElement("div");
        square.textContent = this.kmap[r][c] ? "1" : "0";
        square.className = this.kmap[r][c] ? "kmap-cell is-one" : "kmap-cell";

        const groupsForThisCell = [];
        for (let g = 0; g < this.groups.length; g++) {
          if (this.groups[g].cells.some(cell => cell.row === r && cell.col === c)) {
            groupsForThisCell.push(g);
          }
        }

        const groupColors = ["#e5534b", "#50c878", "#4c9aff", "#e0a23b", "#b27ae6"];
        const borderStyles = ["solid", "dashed", "dotted", "double", "groove"];

        if (groupsForThisCell.length > 0) {
          const borderWidth = 2;

          if (groupsForThisCell.length === 1) {
            const groupIndex = groupsForThisCell[0];
            const borderElement = document.createElement("div");
            borderElement.style.position = "absolute";
            borderElement.style.top = "-" + borderWidth + "px";
            borderElement.style.left = "-" + borderWidth + "px";
            borderElement.style.width = "calc(100% + " + borderWidth * 2 + "px)";
            borderElement.style.height = "calc(100% + " + borderWidth * 2 + "px)";
            borderElement.style.borderRadius = "6px";
            borderElement.style.border =
              borderWidth +
              "px " +
              borderStyles[0] +
              " " +
              groupColors[groupIndex % groupColors.length];
            borderElement.style.boxSizing = "border-box";
            borderElement.style.pointerEvents = "none";
            borderElement.style.zIndex = "1";
            td.appendChild(borderElement);
          } else {
            const borders = ["top", "right", "bottom", "left"];

            for (let i = 0; i < groupsForThisCell.length; i++) {
              const groupIndex = groupsForThisCell[i];
              const color = groupColors[groupIndex % groupColors.length];

              const borderIndex = i % 4;

              const borderElement = document.createElement("div");
              borderElement.style.position = "absolute";
              borderElement.style.boxSizing = "border-box";
              borderElement.style.pointerEvents = "none";
              borderElement.style.zIndex = (i + 1).toString();

              switch (borders[borderIndex]) {
                case "top":
                  borderElement.style.top = "-" + borderWidth + "px";
                  borderElement.style.left = "-" + borderWidth + "px";
                  borderElement.style.width = "calc(100% + " + borderWidth * 2 + "px)";
                  borderElement.style.height = borderWidth * 3 + "px";
                  borderElement.style.borderTop =
                    borderWidth + "px " + borderStyles[i % borderStyles.length] + " " + color;
                  borderElement.style.borderLeft =
                    borderWidth + "px " + borderStyles[i % borderStyles.length] + " " + color;
                  borderElement.style.borderRight =
                    borderWidth + "px " + borderStyles[i % borderStyles.length] + " " + color;
                  borderElement.style.borderTopLeftRadius = "6px";
                  borderElement.style.borderTopRightRadius = "6px";
                  break;
                case "right":
                  borderElement.style.top = "-" + borderWidth + "px";
                  borderElement.style.right = "-" + borderWidth + "px";
                  borderElement.style.width = borderWidth * 3 + "px";
                  borderElement.style.height = "calc(100% + " + borderWidth * 2 + "px)";
                  borderElement.style.borderRight =
                    borderWidth + "px " + borderStyles[i % borderStyles.length] + " " + color;
                  borderElement.style.borderTop =
                    borderWidth + "px " + borderStyles[i % borderStyles.length] + " " + color;
                  borderElement.style.borderBottom =
                    borderWidth + "px " + borderStyles[i % borderStyles.length] + " " + color;
                  borderElement.style.borderTopRightRadius = "6px";
                  borderElement.style.borderBottomRightRadius = "6px";
                  break;
                case "bottom":
                  borderElement.style.bottom = "-" + borderWidth + "px";
                  borderElement.style.left = "-" + borderWidth + "px";
                  borderElement.style.width = "calc(100% + " + borderWidth * 2 + "px)";
                  borderElement.style.height = borderWidth * 3 + "px";
                  borderElement.style.borderBottom =
                    borderWidth + "px " + borderStyles[i % borderStyles.length] + " " + color;
                  borderElement.style.borderLeft =
                    borderWidth + "px " + borderStyles[i % borderStyles.length] + " " + color;
                  borderElement.style.borderRight =
                    borderWidth + "px " + borderStyles[i % borderStyles.length] + " " + color;
                  borderElement.style.borderBottomLeftRadius = "6px";
                  borderElement.style.borderBottomRightRadius = "6px";
                  break;
                case "left":
                  borderElement.style.top = "-" + borderWidth + "px";
                  borderElement.style.left = "-" + borderWidth + "px";
                  borderElement.style.width = borderWidth * 3 + "px";
                  borderElement.style.height = "calc(100% + " + borderWidth * 2 + "px)";
                  borderElement.style.borderLeft =
                    borderWidth + "px " + borderStyles[i % borderStyles.length] + " " + color;
                  borderElement.style.borderTop =
                    borderWidth + "px " + borderStyles[i % borderStyles.length] + " " + color;
                  borderElement.style.borderBottom =
                    borderWidth + "px " + borderStyles[i % borderStyles.length] + " " + color;
                  borderElement.style.borderTopLeftRadius = "6px";
                  borderElement.style.borderBottomLeftRadius = "6px";
                  break;
              }

              td.appendChild(borderElement);
            }

            if (groupsForThisCell.length > 4) {
              for (let i = 4; i < groupsForThisCell.length; i++) {
                const groupIndex = groupsForThisCell[i];
                const color = groupColors[groupIndex % groupColors.length];

                const cornerIndex = (i - 4) % 4;
                const cornerElement = document.createElement("div");
                cornerElement.style.position = "absolute";
                cornerElement.style.width = "10px";
                cornerElement.style.height = "10px";
                cornerElement.style.backgroundColor = color;
                cornerElement.style.zIndex = (i + 1).toString();

                switch (cornerIndex) {
                  case 0:
                    cornerElement.style.top = "0";
                    cornerElement.style.left = "0";
                    break;
                  case 1:
                    cornerElement.style.top = "0";
                    cornerElement.style.right = "0";
                    break;
                  case 2:
                    cornerElement.style.bottom = "0";
                    cornerElement.style.right = "0";
                    break;
                  case 3:
                    cornerElement.style.bottom = "0";
                    cornerElement.style.left = "0";
                    break;
                }

                td.appendChild(cornerElement);
              }
            }
          }
        }

        td.appendChild(square);
        tr.appendChild(td);
      }

      table.appendChild(tr);
    }

    tableWrapper.appendChild(table);
    container.appendChild(tableWrapper);

    const exprContainer = document.createElement("div");
    exprContainer.className = "kmap-boolean-expression";

    const exprLabel = document.createElement("span");
    exprLabel.className = "kmap-expr-label";
    exprLabel.textContent = "Minimized Boolean Expression:";
    exprContainer.appendChild(exprLabel);

    const exprValue = document.createElement("span");
    exprValue.className = "kmap-expr-value";
    exprValue.textContent = `${this.outputLabels[0]} = ${this.generateBooleanExpression()}`;
    exprContainer.appendChild(exprValue);

    container.appendChild(exprContainer);

    return container;
  }

  private getColumnHeader(col: number): string {
    if (this.inputCount === 1) {
      return col === 0 ? "0" : "1";
    } else if (this.inputCount === 2) {
      return col === 0 ? "0" : "1";
    } else {
      const grayCode = ["00", "01", "11", "10"];
      return grayCode[col];
    }
  }

  private getRowHeader(row: number): string {
    if (this.kmap.length <= 1) return "";

    if (this.inputCount === 2) {
      return row === 0 ? "0" : "1";
    } else if (this.inputCount >= 3) {
      if (this.kmap.length <= 2) return row === 0 ? "0" : "1";

      const grayCode2d = ["00", "01", "11", "10"];
      return grayCode2d[row];
    }

    return "";
  }

  public createCircuitFromExpression(circuitBoard: any): void {
    const booleanExpr = this.generateBooleanExpression();

    const verilogCode = this.convertBooleanToVerilog(booleanExpr);

    const converter = new VerilogCircuitConverter(circuitBoard);
    converter.importVerilogCode(verilogCode);
  }

  private convertBooleanToVerilog(expr: string): string {
    const inputs = this.inputLabels.map(label => `input ${label}`).join(", ");
    const outputs = this.outputLabels.map(label => `output ${label}`).join(", ");

    const verilogExpr = expr.replace(/∧/g, "&").replace(/∨/g, "|").replace(/¬/g, "~");

    return `module boolean_circuit(${inputs}, ${outputs});
      assign ${this.outputLabels[0]} = ${verilogExpr};
    endmodule`;
  }
}
