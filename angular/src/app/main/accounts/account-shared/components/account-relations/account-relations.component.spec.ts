import { ComponentFixture, TestBed } from '@angular/core/testing';

import { AccountRelationsComponent } from './account-relations.component';

describe('AccountRelationsComponent', () => {
  let component: AccountRelationsComponent;
  let fixture: ComponentFixture<AccountRelationsComponent>;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      declarations: [ AccountRelationsComponent ]
    })
    .compileComponents();

    fixture = TestBed.createComponent(AccountRelationsComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });

  it('should create', () => {
    expect(component).toBeTruthy();
  });
});
