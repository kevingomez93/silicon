LI sp, 256
LI a0, 5
CALL sum
EBREAK

sum:
  BEQZ a0, done
  ADDI sp, sp, -16
  SW ra, 12(sp)
  SW a0, 8(sp)
  ADDI a0, a0, -1
  CALL sum
  LW ra, 12(sp)
  LW t0, 8(sp)
  ADD a0, a0, t0
  ADDI sp, sp, 16
done:
  RET
