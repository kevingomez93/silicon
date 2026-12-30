.data
items: .word 1, 2, 3, 4
.text
LI a0, 0
LI t0, 2
pass:
  LA t1, items
  LI t2, 4
loop:
  LW t3, 0(t1)
  ADD a0, a0, t3
  ADDI t1, t1, 4
  ADDI t2, t2, -1
  BNEZ t2, loop
  ADDI t0, t0, -1
  BNEZ t0, pass
EBREAK
