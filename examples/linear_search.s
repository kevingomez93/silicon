.data
items: .word 7, 4, 1, 9, 3
.text
LA t0, items
LI t1, 9  # key
LI t2, 5
LI a0, 0
scan:
  LW t3, 0(t0)
  BEQ t3, t1, done
  ADDI t0, t0, 4
  ADDI a0, a0, 1
  BLT a0, t2, scan
LI a0, -1
done:
  EBREAK
