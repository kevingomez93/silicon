# Double a0 in a subroutine
LI a0, 21
JAL ra, double
SW a0, 0(zero)
EBREAK

double:
  ADD a0, a0, a0
  RET
