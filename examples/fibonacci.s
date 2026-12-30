# Fibonacci · F(10) = 55 in a0
LI a0, 0
LI a1, 1
LI t0, 10

loop:
  ADD t1, a0, a1
  MV a0, a1
  MV a1, t1
  ADDI t0, t0, -1
  BNEZ t0, loop

SW a0, 0(zero)
EBREAK
