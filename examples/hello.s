.data
msg: .asciz "Hello CPU"
.text
LA a1, msg
LBU a0, 0(a1)
ECALL
