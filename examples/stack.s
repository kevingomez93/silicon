LI sp, 256
LI t0, 11
LI t1, 22
ADDI sp, sp, -16
SW t0, 0(sp)
ADDI sp, sp, -16
SW t1, 0(sp)
LW a0, 0(sp)
ADDI sp, sp, 16
LW a1, 0(sp)
ADDI sp, sp, 16
EBREAK
