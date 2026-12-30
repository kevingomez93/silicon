.data
first: .word 3
.space 60
second: .word 7
.text
LI a0, 0
LI t0, 4
loop:
  LW t1, first(zero)
  LW t2, second(zero)
  ADD a0, a0, t1
  ADD a0, a0, t2
  ADDI t0, t0, -1
  BNEZ t0, loop
EBREAK
