import {
  ConflictException,
  Injectable,
  NotFoundException,
  UnauthorizedException,
} from '@nestjs/common';
import { PasswordService } from '../../password/password.service';
import { SignUpDto } from '../dto/signup.dto';
import { UsersService } from '../../users/users.service';
import { LoginDto } from '../dto/login.dto';

@Injectable()
export class AuthService {
  constructor(
    private readonly passwordService: PasswordService,
    private readonly usersService: UsersService,
  ) {}

  async signup(signupDto: SignUpDto) {
    // first check duplicate email
    const user = await this.usersService.findByEmail(signupDto.email);

    if (!user) {
      throw new ConflictException('Email is already registered');
    }

    const hashedPassword = await this.passwordService.hashPassword(
      signupDto.password,
    );

    const { password, email, ...userDetails } = signupDto;
    const newFormattedEmail = signupDto.email.toLocaleLowerCase().trim();
    this.usersService.createUser({
      ...userDetails,
      password: hashedPassword,
      email: newFormattedEmail,
    });
  }

  async login(loginDto: LoginDto) {
    const user = await this.usersService.findByEmail(loginDto.email);
    if (!user) {
      throw new UnauthorizedException('Invalid email or password');
    }

    const isValidPassword = await this.passwordService.verifyPassword(
      loginDto.password,
      user.passwordHash,
    );

    if (!isValidPassword) {
      throw new UnauthorizedException('Invalid password');
    }

    // we will write here logic of access token
  }
}
