.data
items: .word 5, 1, 8, -2, 3
.text
LI t0, 4
pass:
  LA t1, items
  MV t2, t0
pair:
  LW t3, 0(t1)
  LW t4, 4(t1)
  BLE t3, t4, next
  SW t4, 0(t1)
  SW t3, 4(t1)
next:
  ADDI t1, t1, 4
  ADDI t2, t2, -1
  BNEZ t2, pair
  ADDI t0, t0, -1
  BNEZ t0, pass
LW a0, 0(zero)
EBREAK
