.data
items: .word 3, 1, 4, 1, 16
.text
LA t0, items
LI t1, 5
LI a0, 0
loop:
  LW t2, 0(t0)
  ADD a0, a0, t2
  ADDI t0, t0, 4
  ADDI t1, t1, -1
  BNEZ t1, loop
EBREAK
