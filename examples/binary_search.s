.data
items: .word 1, 3, 5, 7, 12, 18, 21
.text
LA t0, items
LI t1, 12 # key
LI t2, 0  # low
LI t3, 6  # high
loop:
  BGT t2, t3, miss
  ADD a0, t2, t3
  SRLI a0, a0, 1
  SLLI t4, a0, 2
  ADD t4, t0, t4
  LW t5, 0(t4)
  BEQ t5, t1, done
  BLT t5, t1, right
  ADDI t3, a0, -1
  J loop
right:
  ADDI t2, a0, 1
  J loop
miss:
  LI a0, -1
done:
  EBREAK
