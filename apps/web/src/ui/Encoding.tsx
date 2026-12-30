import { X } from "lucide-react";
import { hex, type Row } from "../engine/types";
import { IconButton } from "./shared";

// Ordered from bit 31 down to bit 7. The low seven bits always hold the opcode.
const layouts = {
  R: [
    ["funct7", 7],
    ["rs2", 5],
    ["rs1", 5],
    ["funct3", 3],
    ["rd", 5],
  ],
  I: [
    ["imm", 12],
    ["rs1", 5],
    ["funct3", 3],
    ["rd", 5],
  ],
  Shift: [
    ["funct7", 7],
    ["shamt", 5],
    ["rs1", 5],
    ["funct3", 3],
    ["rd", 5],
  ],
  S: [
    ["imm[11:5]", 7],
    ["rs2", 5],
    ["rs1", 5],
    ["funct3", 3],
    ["imm[4:0]", 5],
  ],
  B: [
    ["imm[12|10:5]", 7],
    ["rs2", 5],
    ["rs1", 5],
    ["funct3", 3],
    ["imm[4:1|11]", 5],
  ],
  U: [
    ["imm[31:12]", 20],
    ["rd", 5],
  ],
  J: [
    ["imm[20|10:1|11|19:12]", 20],
    ["rd", 5],
  ],
  Fence: [
    ["fm", 4],
    ["pred", 4],
    ["succ", 4],
    ["rs1", 5],
    ["funct3", 3],
    ["rd", 5],
  ],
  System: [
    ["funct12", 12],
    ["rs1", 5],
    ["funct3", 3],
    ["rd", 5],
  ],
} as const;
function format({ word, decoded }: Row): keyof typeof layouts {
  switch (word & 127) {
    case 0x33:
      return "R";
    case 0x23:
      return "S";
    case 0x63:
      return "B";
    case 0x37:
    case 0x17:
      return "U";
    case 0x6f:
      return "J";
    case 0x0f:
      return "Fence";
    case 0x73:
      return "System";
    default:
      return ["SLLI", "SRLI", "SRAI"].includes(decoded.op) ? "Shift" : "I";
  }
}
export function Encoding({ row, close }: { row: Row; close: () => void }) {
  const kind = format(row);
  const fields = [...layouts[kind], ["opcode", 7] as const];
  const bits = row.word.toString(2).padStart(32, "0");
  const type = kind.length === 1 ? kind : "I";
  let start = 0;
  return (
    <section className="popup encoding" aria-label="Instruction encoding">
      <div>
        <strong>{row.text}</strong>
        <IconButton title="Close encoding" onClick={close}>
          <X />
        </IconButton>
      </div>
      <p>
        Line {row.line} · {type}-type · {hex(row.word)}
      </p>
      <div className="bits">
        {fields.map(([label, length], i) => {
          const segment = bits.slice(start, start + length);
          start += length;
          return (
            <span key={label} data-tone={i % 4} title={label}>
              {segment}
            </span>
          );
        })}
      </div>
      <div className="fields">
        {fields.map(([label, length], i) => {
          const offset = fields.slice(0, i).reduce((n, f) => n + f[1], 0);
          const value = parseInt(bits.slice(offset, offset + length), 2);
          return (
            <span key={label} data-tone={i % 4}>
              {label}{" "}
              <b>
                {label.startsWith("r")
                  ? "x" + value
                  : hex(value, Math.ceil(length / 4))}
              </b>
            </span>
          );
        })}
      </div>
      {row.decoded.imm !== null && (
        <div className="imm">
          Decoded immediate <b>{row.decoded.imm}</b>
        </div>
      )}
    </section>
  );
}
