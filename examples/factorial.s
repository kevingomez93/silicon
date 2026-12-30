LI a0, 1
LI t0, 5
outer:
  MV t1, a0
  MV t2, t0
  LI a0, 0
inner:
  ADD a0, a0, t1
  ADDI t2, t2, -1
  BNEZ t2, inner
  ADDI t0, t0, -1
  BNEZ t0, outer
EBREAK
