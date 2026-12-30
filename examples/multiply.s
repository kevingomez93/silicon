# Multiply 6 × 4 using addition
LI x1, 6
LI x2, 4
LI x3, 0

loop:
  ADD x3, x3, x1
  ADDI x2, x2, -1
  BNEZ x2, loop

# x3 = 24
EBREAK
