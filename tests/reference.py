"""Optional independent RV32I check. See README for LLVM and Unicorn setup."""

import json
import random
import subprocess
import tempfile
from pathlib import Path

from unicorn import UC_ARCH_RISCV, UC_MODE_RISCV32, Uc
from unicorn.riscv_const import UC_RISCV_REG_PC, UC_RISCV_REG_X0


def sample():
    rng = random.Random(42)
    lines = [
        "lui x1, 0x80000",
        "addi x1, x1, -1",
        "addi x2, x0, -1",
        "addi x3, x0, 33",
        "addi x4, x0, -128",
        "addi x5, x0, 1024",
        "sw x1, 0(x5)",
        "sh x4, -2(x5)",
        "sb x4, 7(x5)",
        "lb x6, 7(x5)",
        "lbu x7, 7(x5)",
        "lh x8, -2(x5)",
        "lhu x9, -2(x5)",
        "lw x10, 0(x5)",
        "fence",
        "fence rw, w",
        "fence.tso",
        "jal x12, 4",
        "auipc x13, 0",
        "jalr x0, 9(x13)",
    ]
    for op in ("beq", "bne", "blt", "bge", "bltu", "bgeu"):
        # Two opposite conditions exercise fall-through and taken targets.
        pair = [(1, 1), (1, 2)] if op in ("beq", "bne") else [(1, 2), (2, 1)]
        for a, b in pair:
            lines.extend([f"{op} x{a}, x{b}, 8", "addi x14, x14, 1"])
    for _ in range(8):
        for op in [
            "add",
            "sub",
            "sll",
            "slt",
            "sltu",
            "xor",
            "srl",
            "sra",
            "or",
            "and",
        ]:
            lines.append(
                f"{op} x{rng.randrange(15, 32)}, x{rng.randrange(1, 11)}, x{rng.randrange(1, 11)}"
            )
        for op in [
            "addi",
            "slti",
            "sltiu",
            "xori",
            "ori",
            "andi",
            "slli",
            "srli",
            "srai",
        ]:
            n = (
                rng.randrange(32)
                if op in ("slli", "srli", "srai")
                else rng.randrange(-2048, 2048)
            )
            lines.append(f"{op} x{rng.randrange(15, 32)}, x{rng.randrange(1, 11)}, {n}")
    return lines + ["ebreak"]


def check(directory, lines, seen):
    asm = directory / "test.s"
    obj = directory / "test.o"
    raw = directory / "test.bin"
    asm.write_text("\n".join(lines) + "\n")
    subprocess.run(
        ["llvm-mc", "-triple=riscv32", "-filetype=obj", asm, "-o", obj], check=True
    )
    subprocess.run(
        ["llvm-objcopy", "-O", "binary", "--only-section=.text", obj, raw], check=True
    )
    image = raw.read_bytes()
    # Code and data do not overlap in Unicorn's unified address space.
    assert len(image) < 1022
    reference = Uc(UC_ARCH_RISCV, UC_MODE_RISCV32)
    reference.mem_map(0, 4096)
    reference.mem_write(0, image)
    reference.reg_write(UC_RISCV_REG_PC, 0)
    output = subprocess.check_output(
        ["cargo", "run", "-q", "-p", "cpu-core", "--", asm]
    )
    *events, final = map(json.loads, output.splitlines())
    registers = [0] * 32
    for event in events:
        pc = reference.reg_read(UC_RISCV_REG_PC)
        op = event["decoded"]["op"]
        seen.add(op)
        assert event["pc"] == pc, event
        assert event["word"] == int.from_bytes(image[pc : pc + 4], "little"), event
        # Both environment instructions use SILICON's local halt convention.
        if op in ("EBREAK", "ECALL"):
            assert event["halt"] and event["next"] == pc and event == events[-1]
            break
        reference.emu_start(pc, 4096, count=1)
        assert reference.reg_read(UC_RISCV_REG_PC) == event["next"], event
        if event["result"] is not None:
            registers[event["decoded"]["rd"]] = event["result"]
        assert registers == [
            reference.reg_read(UC_RISCV_REG_X0 + i) for i in range(32)
        ], event
        mem = event["memory"]
        if mem:
            data = reference.mem_read(mem["address"], mem["width"])
            assert int.from_bytes(data, "little") == mem["value"], event
    assert registers == final["registers"]
    return len(events)


if __name__ == "__main__":
    covered = set()
    with tempfile.TemporaryDirectory() as folder:
        count = check(Path(folder), sample(), covered)
        count += check(Path(folder), ["ecall"], covered)
    assert len(covered) == 40, covered
    print(
        f"{count} steps across {len(covered)} RV32I instructions matched LLVM encodings."
    )
    print(
        "Unicorn matched PC, registers and accessed memory outside the two local halts."
    )
