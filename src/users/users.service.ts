import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { User } from './entities/user.entity';
import { UserRole } from './enums/user-role.enum';
import { UserType } from './enums/user-type.enum';
import { CreateUserData } from '../auth/types/created-user';

@Injectable()
export class UsersService {
  constructor(
    @InjectRepository(User)
    private readonly usersRepository: Repository<User>,
  ) {}

async createUser(data: CreateUserData): Promise<User> {
  const newUser = this.usersRepository.create({
    facultyId: data.facultyId,
    email: data.email,
    name: data.name,
    passwordHash: data.passwordHash,
    isForeign: false,
    type: UserType.GENERAL,
    role: UserRole.STUDENT,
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

}
