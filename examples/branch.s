LI t0, 8
LI a0, 0
loop:
  ANDI t1, t0, 1
  BEQZ t1, even
  ADDI a0, a0, 1
even:
  ADDI t0, t0, -1
  BNEZ t0, loop
EBREAK
