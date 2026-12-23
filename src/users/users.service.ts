import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { User } from './entities/user.entity';
import { SignUpDto } from '../auth/dto/signup.dto';
import { UserRole } from './enums/user-role.enum';
import { UserType } from './enums/user-type.enum';

@Injectable()
export class UsersService {
  constructor(
    @InjectRepository(User)
    private readonly usersRepository: Repository<User>,
  ) {}

  async createUser(signupDto: SignUpDto): Promise<User> {
    const newUser = this.usersRepository.create({
      facultyId: 1, // should search db to find college id;
      email: signupDto.email,
      fullName: signupDto.username,
      isForeign: false,
      type: UserType.GENERAL,
      role: UserRole.STUDENT,
      passwordHash: signupDto.password,
      dataRelated: null,
    });
    return this.usersRepository.save(newUser);
  }

  async findByEmail(email: string): Promise<User | null> {
    const normalizedEmail = email.toLowerCase().trim();
    return this.usersRepository.findOneBy({ email: normalizedEmail });
  }

  async findById(id: number): Promise<User | null> {
    return this.usersRepository.findOneBy({ userId: id });
  }

  //Promise< number>
  // should put this function in college service
  //   async findCollegeId(collegeName: string) {}
}
