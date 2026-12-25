import {
  IsArray,
  IsEmail,
  IsEnum,
  IsInt,
  IsOptional,
  IsString,
  MaxLength,
  Min,
  MinLength,
} from "class-validator";
import { Type } from "class-transformer";
import { AccountStatus, AccountType, EnrollmentStatus, PaymentPlanType } from "@prisma/client";

export class CreateUserDto {
  @IsString()
  @MinLength(2)
  fullName!: string;

  /** Official email / Gmail address (login username). */
  @IsEmail()
  email!: string;

  @IsEnum(AccountType)
  accountType!: AccountType;

  /** Mobile number — required for admin-created accounts. */
  @IsString()
  @MinLength(5)
  @MaxLength(30)
  phone!: string;

  @IsOptional()
  @IsString()
  designation?: string;

  @IsOptional()
  @IsString()
  experience?: string | null;

  @IsOptional()
  @IsString()
  bio?: string | null;

  @IsOptional()
  @IsString()
  track?: string;

  @IsOptional()
  @IsString()
  departmentId?: string;

  @IsOptional()
  @IsString()
  batchId?: string;

  /** Intern: internship window (ISO date). */
  @IsOptional()
  @IsString()
  internshipStart?: string | null;

  @IsOptional()
  @IsString()
  internshipEnd?: string | null;

  /** Student: enroll into these courses on create. */
  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  courseIds?: string[];

  /** Student: assigned teacher (STAFF user). */
  @IsOptional()
  @IsString()
  teacherId?: string | null;

  /** Student: enrollment lifecycle status. */
  @IsOptional()
  @IsEnum(EnrollmentStatus)
  enrollmentStatus?: EnrollmentStatus;

  /** Student: enrollment date (ISO date). */
  @IsOptional()
  @IsString()
  enrollmentStartDate?: string;

  /** Student: course start date (ISO date). */
  @IsOptional()
  @IsString()
  courseStartDate?: string;

  @IsOptional()
  @IsInt()
  @Min(0)
  monthlyFee?: number;

  @IsOptional()
  @IsInt()
  @Min(0)
  totalCourseFee?: number;

  @IsOptional()
  @IsInt()
  @Min(1)
  courseDurationMonths?: number;

  @IsOptional()
  @IsEnum(PaymentPlanType)
  paymentType?: PaymentPlanType;

  @IsOptional()
  @IsInt()
  @Min(0)
  installment1Amount?: number;

  @IsOptional()
  @IsInt()
  @Min(0)
  installment2Amount?: number;

  @IsOptional()
  @IsString()
  feeStartDate?: string;

  @IsOptional()
  @IsInt()
  @Min(1)
  feeDueDay?: number;
}

export class UpdateUserDto {
  @IsOptional()
  @IsString()
  @MinLength(2)
  fullName?: string;

  @IsOptional()
  @IsEmail()
  email?: string;

  @IsOptional()
  @IsEnum(AccountType)
  accountType?: AccountType;

  @IsOptional()
  @IsEnum(AccountStatus)
  status?: AccountStatus;

  /** If set (min 8 chars), replaces login password. */
  @IsOptional()
  @IsString()
  @MinLength(8)
  password?: string;

  @IsOptional()
  @IsString()
  designation?: string;

  @IsOptional()
  @IsString()
  experience?: string | null;

  @IsOptional()
  @IsString()
  bio?: string | null;

  @IsOptional()
  @IsString()
  phone?: string;

  @IsOptional()
  @IsString()
  track?: string;

  @IsOptional()
  @IsString()
  profileImage?: string;

  @IsOptional()
  @IsString()
  departmentId?: string | null;

  @IsOptional()
  @IsString()
  batchId?: string | null;

  @IsOptional()
  @IsInt()
  monthlyFee?: number;

  @IsOptional()
  @IsString()
  feeStartDate?: string;

  @IsOptional()
  @IsInt()
  feeDueDay?: number;

  @IsOptional()
  @IsString()
  internshipStart?: string | null;

  @IsOptional()
  @IsString()
  internshipEnd?: string | null;

  @IsOptional()
  @IsEnum(PaymentPlanType)
  paymentType?: PaymentPlanType | null;

  @IsOptional()
  @IsInt()
  installment1Amount?: number | null;

  @IsOptional()
  @IsInt()
  installment2Amount?: number | null;

  @IsOptional()
  @IsInt()
  courseDurationMonths?: number | null;

  @IsOptional()
  @IsInt()
  totalCourseFee?: number | null;

  /** Replace student enrollments with these course IDs. */
  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  courseIds?: string[];

  /** Student: assign/remove a teacher on all enrollments (null removes). */
  @IsOptional()
  @IsString()
  teacherId?: string | null;

  /** Student: set lifecycle status on all enrollments. */
  @IsOptional()
  @IsEnum(EnrollmentStatus)
  enrollmentStatus?: EnrollmentStatus;

  /** Student: enrollment date (ISO date). */
  @IsOptional()
  @IsString()
  enrollmentStartDate?: string | null;

  /** Student: course start date (ISO date). */
  @IsOptional()
  @IsString()
  courseStartDate?: string | null;
}

export class SendCredentialsDto {
  /** Plaintext password generated during create/reset — verified against the hash. */
  @IsString()
  @MinLength(1)
  password!: string;
}

export class ListUsersQueryDto {
  @IsOptional()
  @IsString()
  q?: string;

  @IsOptional()
  @IsEnum(AccountType)
  accountType?: AccountType;

  @IsOptional()
  @IsEnum(AccountStatus)
  status?: AccountStatus;

  /** Filter students enrolled in this course. */
  @IsOptional()
  @IsString()
  courseId?: string;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  page?: number;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  pageSize?: number;
}
